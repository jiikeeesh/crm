"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  cleanerFinishJobSafeAction,
  cleanerUpdateJobProgressAction,
  sendBankTransferFinalInvoiceAction,
} from "@/actions/jobs";
import {
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Mail,
  QrCode,
  RefreshCw,
  Lock,
} from "lucide-react";
import { useScreenWakeLock } from "@/lib/device-features";

interface CleanerStripeLink {
  id: string;
  url: string;
  amount: number;
  status: string;
  expiresAt: string;
  emailedTo?: string | null;
}

function formatCountdown(expiresAtIso: string): {
  label: string;
  expired: boolean;
} {
  const diff = new Date(expiresAtIso).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) {
    return { label: "Expired", expired: true };
  }
  const totalSecs = Math.floor(diff / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return {
    label: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
    expired: false,
  };
}

export function CleanerFinishJobPanel({
  jobId,
  remainingBalance,
  customerEmail,
  photosReady,
  initialLink,
}: {
  jobId: string;
  remainingBalance: number;
  customerEmail?: string | null;
  photosReady: boolean;
  initialLink?: CleanerStripeLink | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"STRIPE" | "HAND_CASH">(
    initialLink ? "STRIPE" : "STRIPE"
  );
  const [link, setLink] = useState<CleanerStripeLink | null>(
    initialLink || null
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [tickSquare, setTickSquare] = useState<boolean>(true);
  const [tickBankInvoice, setTickBankInvoice] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);
  const [autoClose, setAutoClose] = useState(true);
  const [countdown, setCountdown] = useState(() =>
    initialLink
      ? formatCountdown(initialLink.expiresAt)
      : { label: "30:00", expired: false }
  );
  const autoFinishedRef = useRef(false);
  const finishFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    let active = true;
    if (!link?.url) return;
    QRCode.toDataURL(link.url, {
      width: 240,
      margin: 2,
      color: { dark: "#07222b", light: "#ffffff" },
    })
      .then((u) => {
        if (active) setQrDataUrl(u);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [link?.url]);

  useEffect(() => {
    if (!link || link.status !== "PENDING") return;
    const tick = () => setCountdown(formatCountdown(link.expiresAt));
    const t0 = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(interval);
    };
  }, [link]);

  const runCompleteJob = useCallback(async () => {
    setFinishing(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("jobId", jobId);
      fd.set("status", "JOB_COMPLETED");
      fd.set("autoClose", autoClose ? "1" : "0");
      const res = await cleanerFinishJobSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not complete job.");
      } else {
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not complete job."
      );
    } finally {
      setFinishing(false);
    }
  }, [jobId, autoClose, router]);

  const checkStatus = useCallback(
    async (linkId: string, silent = false) => {
      if (!silent) setChecking(true);
      try {
        const res = await fetch(
          `/api/payments/links/${encodeURIComponent(linkId)}/status?autoClose=${autoClose ? "1" : "0"}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          link?: { status: string; expiresAt: string; jobStatus?: string | null };
        };
        if (data.ok && data.link) {
          const nextStatus = data.link.status;
          setLink((prev) =>
            prev
              ? { ...prev, status: nextStatus, expiresAt: data.link!.expiresAt }
              : prev
          );
          if (nextStatus === "PAID") {
            const alreadyDoneOnServer =
              data.link.jobStatus === "JOB_COMPLETED" ||
              data.link.jobStatus === "JOB_CLOSED";
            if (!alreadyDoneOnServer && photosReady && !autoFinishedRef.current) {
              autoFinishedRef.current = true;
              await runCompleteJob();
            } else {
              router.refresh();
            }
          }
        }
      } catch {
        // ignore transient network errors
      } finally {
        if (!silent) setChecking(false);
      }
    },
    [autoClose, photosReady, router, runCompleteJob]
  );

  // Live 3-second automatic Square check while QR/link is active
  useEffect(() => {
    if (!link || link.status !== "PENDING") return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkStatus(link.id, true);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [link, checkStatus]);

  useScreenWakeLock(Boolean(link && link.status === "PENDING" && !countdown.expired));

  const sendSelectedFinalPaymentOptions = async (alsoEmailSquare: boolean) => {
    setError(null);
    setBankNotice(null);
    if (!tickSquare && !tickBankInvoice) {
      setError(
        "Please tick at least one final payment option (Square or Bank Transfer Invoice Email)."
      );
      return;
    }
    setCreating(true);
    try {
      if (tickSquare) {
        const res = await fetch("/api/payments/links/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobId,
            purpose: "BALANCE",
            amount: remainingBalance,
            sendChannels: alsoEmailSquare && customerEmail ? ["EMAIL"] : [],
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          link?: CleanerStripeLink;
        };
        if (!res.ok || !data.ok || !data.link) {
          setError(data.error || "Failed to generate Square link.");
          return;
        }
        setLink(data.link);
        setCountdown(formatCountdown(data.link.expiresAt));
      }

      if (tickBankInvoice) {
        const bankRes = await sendBankTransferFinalInvoiceAction({
          jobId,
          amountDueOverride: remainingBalance,
        });
        if (!bankRes.ok) {
          setError(bankRes.error || "Failed to email bank transfer invoice.");
          return;
        }
        setBankNotice(
          bankRes.message ||
            `Bank transfer invoice emailed to ${bankRes.emailedTo || customerEmail}.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to send final payment option."
      );
    } finally {
      setCreating(false);
    }
  };

  const createStripeLink = async (alsoEmail: boolean) => {
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/payments/links/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          purpose: "BALANCE",
          amount: remainingBalance,
          sendChannels: alsoEmail && customerEmail ? ["EMAIL"] : [],
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        link?: CleanerStripeLink;
      };
      if (!res.ok || !data.ok || !data.link) {
        setError(data.error || "Failed to generate Square link.");
        return;
      }
      setLink(data.link);
      setCountdown(formatCountdown(data.link.expiresAt));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate Square link."
      );
    } finally {
      setCreating(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const stripePaid = link?.status === "PAID" || remainingBalance <= 0;
  const linkExpired =
    link?.status === "EXPIRED" ||
    (link?.status === "PENDING" && countdown.expired);

  // Hidden form to mark job completed once Stripe is verified (or balance is already $0)
  return (
    <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 space-y-2.5">
      <form ref={finishFormRef} action={cleanerUpdateJobProgressAction}>
        <input type="hidden" name="jobId" value={jobId} />
        <input type="hidden" name="status" value="JOB_COMPLETED" />
        <input type="hidden" name="autoClose" value={autoClose ? "1" : "0"} />
      </form>

      <div className="text-xs font-bold text-amber-950">
        {stripePaid
          ? "Payment Verified — Ready to Finish Job"
          : `Final Payment Required: A$${remainingBalance.toFixed(2)} AUD`}
      </div>

      {!photosReady ? (
        <div className="flex items-start gap-2 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
          <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <strong>After Cleaning Photo Required:</strong> Take or upload at
            least 1 <strong>After Cleaning</strong> photo above to unlock QR
            Code / Hand Cash payment &amp; finish this job.
          </div>
        </div>
      ) : stripePaid ? (
        <div className="space-y-2">
          {link?.status === "PAID" && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              Square payment verified automatically!
            </div>
          )}
          {error && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
              {error}
            </div>
          )}
          <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoClose}
              onChange={(e) => setAutoClose(e.target.checked)}
              className="rounded border-slate-300 text-[#0a6c7a]"
            />
            Close job automatically when finishing
          </label>
          <button
            type="button"
            disabled={!photosReady || finishing}
            onClick={() => void runCompleteJob()}
            className="w-full py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            {finishing
              ? "Finishing Job..."
              : autoClose
                ? "Complete & Close Job"
                : "Mark Job Completed"}
          </button>
        </div>
      ) : (
        <>
          {/* Payment Mode Switcher: Stripe QR/Email vs Hand Cash */}
          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-lg border border-amber-200">
            <button
              type="button"
              onClick={() => setMode("STRIPE")}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition ${
                mode === "STRIPE"
                  ? "bg-[#0a6c7a] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Square / Bank Invoice
            </button>
            <button
              type="button"
              onClick={() => setMode("HAND_CASH")}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold cursor-pointer transition ${
                mode === "HAND_CASH"
                  ? "bg-amber-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              Hand Cash
            </button>
          </div>

          {error && (
            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
              {error}
            </div>
          )}

          {bankNotice && (
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              {bankNotice}
            </div>
          )}

          {mode === "STRIPE" ? (
            <div className="space-y-2.5">
              {/* Tickable Final Payment Options (Cleaner) */}
              <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700">
                  Select Final Payment Option(s) to Send:
                </div>
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tickSquare}
                    onChange={(e) => setTickSquare(e.target.checked)}
                    className="rounded border-slate-300 text-[#0a6c7a]"
                  />
                  <QrCode className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                  Square Payment Link &amp; QR
                </label>
                <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tickBankInvoice}
                    disabled={!customerEmail}
                    onChange={(e) => setTickBankInvoice(e.target.checked)}
                    className="rounded border-slate-300 text-[#0a6c7a]"
                  />
                  <Building2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  Email Invoice with Bank Transfer Details{" "}
                  {customerEmail ? "" : "(no customer email)"}
                </label>
              </div>

              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoClose}
                  onChange={(e) => setAutoClose(e.target.checked)}
                  className="rounded border-slate-300 text-[#0a6c7a]"
                />
                Close job automatically once Square payment is received
              </label>

              {link && link.status === "PENDING" && !linkExpired ? (
                <div className="bg-white border border-[#cde0e3] rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#0a6c7a]">
                      A${link.amount.toFixed(2)} AUD
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-mono font-bold">
                      <Clock className="w-3 h-3" />
                      {countdown.label}
                    </span>
                  </div>

                  {qrDataUrl && (
                    <div className="flex flex-col items-center py-2 bg-[#f3f8f8] rounded-xl border border-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrDataUrl}
                        alt="Square QR code"
                        className="w-48 h-48 rounded-lg bg-white p-1.5 border border-slate-200"
                      />
                      <span className="text-[11px] text-slate-600 font-semibold mt-1">
                        Show this QR to customer to pay on Square
                      </span>
                    </div>
                  )}

                  {link.emailedTo && (
                    <div className="text-[11px] text-emerald-700 font-medium text-center">
                      Payment link &amp; QR emailed to {link.emailedTo}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyLink(link.url)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy Link
                        </>
                      )}
                    </button>
                    {!link.emailedTo && customerEmail && (
                      <button
                        type="button"
                        disabled={creating}
                        onClick={() => createStripeLink(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#07222b] hover:bg-[#0e3642] text-[#f5b841] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Mail className="w-3 h-3" />
                        Email Link &amp; QR
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => checkStatus(link.id, false)}
                      disabled={checking}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60 ml-auto"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${checking ? "animate-spin" : ""}`}
                      />
                      {checking ? "Checking..." : "Check Payment"}
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 text-center">
                    Auto-checking Square every 5s — job will automatically{" "}
                    <strong>
                      {autoClose ? "complete & close" : "mark completed"}
                    </strong>{" "}
                    once paid (with Before &amp; After photos).
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={creating || (!tickSquare && !tickBankInvoice)}
                    onClick={() => void sendSelectedFinalPaymentOptions(false)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {tickSquare ? (
                      <QrCode className="w-4 h-4" />
                    ) : (
                      <Building2 className="w-4 h-4" />
                    )}
                    {creating
                      ? "Sending..."
                      : tickSquare && tickBankInvoice
                        ? "Show Square QR + Email Bank Invoice"
                        : tickBankInvoice
                          ? "Email Bank Details Invoice"
                          : "Show Square QR"}
                  </button>
                  <button
                    type="button"
                    disabled={
                      creating ||
                      !customerEmail ||
                      (!tickSquare && !tickBankInvoice)
                    }
                    onClick={() => void sendSelectedFinalPaymentOptions(true)}
                    title={
                      customerEmail
                        ? `Email selected payment option(s) to ${customerEmail}`
                        : "No customer email on file"
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#07222b] hover:bg-[#0e3642] disabled:opacity-40 text-[#f5b841] text-xs font-bold cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    {tickSquare && tickBankInvoice
                      ? "Email Square + Bank Invoice"
                      : tickBankInvoice
                        ? "Email Bank Invoice"
                        : "Email Square Link & QR"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form action={cleanerUpdateJobProgressAction} className="space-y-2">
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="status" value="JOB_COMPLETED" />
              <input
                type="hidden"
                name="paymentCheckMethod"
                value="HAND_CASH"
              />
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-semibold text-amber-950 whitespace-nowrap">
                  Cash Collected (A$):
                </label>
                <input
                  name="collectedAmount"
                  type="number"
                  step="0.01"
                  min={remainingBalance}
                  required
                  defaultValue={remainingBalance.toFixed(2)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold border border-amber-300 rounded-lg bg-white"
                />
              </div>
              <input
                name="paymentReference"
                placeholder="Optional cash handover note"
                className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
              />
              <button
                type="submit"
                disabled={!photosReady}
                className="w-full py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Verify Hand Cash &amp; Finish Job
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
