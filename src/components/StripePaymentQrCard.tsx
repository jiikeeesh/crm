"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { NativeShareButton } from "@/components/NativeShareButton";
import { triggerHaptic, useScreenWakeLock } from "@/lib/device-features";
import { sendBankTransferFinalInvoiceAction } from "@/actions/jobs";

export interface ActivePaymentLinkInfo {
  id: string;
  url: string;
  amount: number;
  purpose: string;
  status: string;
  createdAt: string;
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

export function StripePaymentQrCard({
  leadId,
  jobId,
  purpose,
  defaultAmount,
  title,
  subtitle,
  customerEmail,
  customerPhone,
  initialLink,
}: {
  leadId?: string | null;
  jobId?: string | null;
  purpose: "DEPOSIT" | "BALANCE";
  defaultAmount: number;
  title: string;
  subtitle?: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  initialLink?: ActivePaymentLinkInfo | null;
}) {
  const router = useRouter();
  const [link, setLink] = useState<ActivePaymentLinkInfo | null>(
    initialLink || null
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>(
    defaultAmount.toFixed(2)
  );
  const [sendEmail, setSendEmail] = useState<boolean>(Boolean(customerEmail));
  const [sendWhatsapp, setSendWhatsapp] = useState<boolean>(false);
  const [sendSms, setSendSms] = useState<boolean>(Boolean(customerPhone));
  const [tickSquare, setTickSquare] = useState<boolean>(true);
  const [tickBankInvoice, setTickBankInvoice] = useState<boolean>(false);
  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState<{
    label: string;
    expired: boolean;
  }>(() =>
    initialLink
      ? formatCountdown(initialLink.expiresAt)
      : { label: "30:00", expired: false }
  );

  // Render crisp QR code whenever link.url changes
  useEffect(() => {
    let active = true;
    if (!link?.url) {
      return;
    }
    QRCode.toDataURL(link.url, {
      width: 220,
      margin: 2,
      color: { dark: "#07222b", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [link?.url]);

  const isPendingActive = Boolean(
    link && link.status === "PENDING" && !countdown.expired
  );
  // Keep phone/tablet screen awake while customer is scanning the live Square QR code
  useScreenWakeLock(isPendingActive);

  // Live 1-second countdown timer while PENDING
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

  const checkStatus = useCallback(
    async (linkId: string, silent = false) => {
      if (!silent) setChecking(true);
      try {
        const res = await fetch(
          `/api/payments/links/${encodeURIComponent(linkId)}/status`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          link?: { status: string; expiresAt: string };
        };
        if (data.ok && data.link) {
          const nextStatus = data.link.status;
          setLink((prev) =>
            prev
              ? {
                  ...prev,
                  status: nextStatus,
                  expiresAt: data.link!.expiresAt,
                }
              : prev
          );
          if (nextStatus === "PAID") {
            triggerHaptic("success");
            router.refresh();
          }
        }
      } catch {
        // ignore transient network errors
      } finally {
        if (!silent) setChecking(false);
      }
    },
    [router]
  );

  // Automatic 3-second Square status polling while PENDING + instant check on tab focus
  useEffect(() => {
    if (!link || link.status !== "PENDING") return;
    const checkNow = () => {
      if (document.visibilityState === "visible") {
        void checkStatus(link.id, true);
      }
    };
    const initial = window.setTimeout(checkNow, 800);
    const interval = window.setInterval(checkNow, 3000);
    window.addEventListener("focus", checkNow);
    document.addEventListener("visibilitychange", checkNow);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("focus", checkNow);
      document.removeEventListener("visibilitychange", checkNow);
    };
  }, [link, checkStatus]);

  const supportsBankOption = purpose === "BALANCE" && Boolean(jobId);

  const handleGenerate = async () => {
    setError(null);
    setBankNotice(null);
    if (supportsBankOption && !tickSquare && !tickBankInvoice) {
      setError(
        "Please tick at least one final payment option (Square or Bank Transfer Invoice Email)."
      );
      return;
    }
    setCreating(true);
    try {
      const parsedAmount = Number(amountInput);
      const effectiveAmount = Number.isFinite(parsedAmount)
        ? parsedAmount
        : defaultAmount;

      if (!supportsBankOption || tickSquare) {
        const channels: string[] = [];
        if (sendEmail && customerEmail) channels.push("EMAIL");
        if (sendWhatsapp && customerPhone) channels.push("WHATSAPP");
        if (sendSms && customerPhone) channels.push("SMS");

        const res = await fetch("/api/payments/links/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leadId: leadId || null,
            jobId: jobId || null,
            purpose,
            amount: effectiveAmount,
            sendChannels: channels,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          link?: ActivePaymentLinkInfo;
        };
        if (!res.ok || !data.ok || !data.link) {
          setError(data.error || "Could not create Square payment link.");
          return;
        }
        setLink(data.link);
        setCountdown(formatCountdown(data.link.expiresAt));
      }

      if (supportsBankOption && tickBankInvoice && jobId) {
        const bankRes = await sendBankTransferFinalInvoiceAction({
          jobId,
          amountDueOverride: effectiveAmount,
        });
        if (!bankRes.ok) {
          setError(bankRes.error || "Could not email bank transfer invoice.");
          return;
        }
        setBankNotice(
          bankRes.message ||
            `Bank transfer invoice emailed to ${bankRes.emailedTo || customerEmail}.`
        );
      }

      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send payment request."
      );
    } finally {
      setCreating(false);
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const isExpired = link?.status === "EXPIRED" || (link?.status === "PENDING" && countdown.expired);
  const isPaid = link?.status === "PAID";

  return (
    <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#07222b] flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-[#0a6c7a]" />
            {title}
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-600 mt-0.5">{subtitle}</p>
          )}
        </div>
        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold shrink-0">
          30-min Expiry
        </span>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {bankNotice && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {bankNotice}
        </div>
      )}

      {/* Active Paid Banner */}
      {isPaid && link && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <div className="font-bold">
              Square Payment Automatically Verified (A${link.amount.toFixed(2)})
            </div>
            <div className="text-[11px] text-emerald-700">
              Link {link.id} is marked Paid and recorded in Finance.
            </div>
          </div>
        </div>
      )}

      {/* Active Pending QR & Auto-Check Panel */}
      {link && link.status === "PENDING" && !isExpired && (
        <div className="bg-white border border-[#cde0e3] rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-bold text-[#0a6c7a]">
              {link.id} &bull; A${link.amount.toFixed(2)} AUD
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[11px] font-bold">
              <Clock className="w-3 h-3" />
              Expires in {countdown.label}
            </span>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center justify-center py-2 bg-[#f3f8f8] rounded-xl border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`Square QR code for ${link.id}`}
                className="w-44 h-44 rounded-lg bg-white p-1.5 border border-slate-200"
              />
              <span className="text-[11px] text-slate-600 font-medium mt-1.5">
                Customer can scan this QR code or open the link below
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyUrl(link.url)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied Link
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </>
              )}
            </button>
            <NativeShareButton
              title={`Squeaky Kleaners Payment — A$${link.amount.toFixed(2)} AUD`}
              text={`Hi, here is your Squeaky Kleaners Square payment link for A$${link.amount.toFixed(2)} AUD:`}
              url={link.url}
              label="Share"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#07222b] hover:bg-[#0e3642] text-white text-xs font-semibold cursor-pointer"
            />
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#e9f6f8] hover:bg-[#cdeaf0] text-[#0a6c7a] text-xs font-semibold"
            >
              Open Checkout
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => checkStatus(link.id, false)}
              disabled={checking}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer disabled:opacity-60 ml-auto"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
              />
              {checking ? "Checking..." : "Check Now"}
            </button>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
            <span>Auto-checking Square every 5 seconds...</span>
            {link.emailedTo && (
              <span className="text-emerald-700 font-medium">
                Emailed to {link.emailedTo}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Expired Notice */}
      {link && isExpired && !isPaid && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Previous link <strong>{link.id}</strong> expired after 30 minutes.
            Generate a fresh link below.
          </span>
        </div>
      )}

      {/* Generate / Re-Generate Controls */}
      {!isPaid && (
        <div className="space-y-2.5 pt-1">
          {supportsBankOption && (
            <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700">
                Final Payment Method(s) to Send:
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tickSquare}
                  onChange={(e) => setTickSquare(e.target.checked)}
                />
                <QrCode className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                Square Payment Link &amp; QR
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tickBankInvoice}
                  disabled={!customerEmail}
                  onChange={(e) => setTickBankInvoice(e.target.checked)}
                />
                <Building2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Email Invoice with Bank Transfer Details{" "}
                {customerEmail ? "" : "(no email)"}
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[11px] font-semibold text-slate-600">
              Amount (AUD):
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-28 px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-white"
            />
            {purpose === "DEPOSIT" && (
              <span className="text-[11px] text-slate-500">
                ($100 + $10 GST = $110.00)
              </span>
            )}
          </div>

          {(!supportsBankOption || tickSquare) && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
              <span className="font-semibold text-slate-600">
                Also send Square via:
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  disabled={!customerEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                />
                Email {customerEmail ? "" : "(no email)"}
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendWhatsapp}
                  disabled={!customerPhone}
                  onChange={(e) => setSendWhatsapp(e.target.checked)}
                />
                WhatsApp
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendSms}
                  disabled={!customerPhone}
                  onChange={(e) => setSendSms(e.target.checked)}
                />
                SMS
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={handleGenerate}
            disabled={
              creating || (supportsBankOption && !tickSquare && !tickBankInvoice)
            }
            className="w-full py-2.5 px-4 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-xs font-bold rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5"
          >
            {supportsBankOption && !tickSquare ? (
              <Building2 className="w-4 h-4" />
            ) : (
              <QrCode className="w-4 h-4" />
            )}
            {creating
              ? "Sending Final Payment Option(s)..."
              : supportsBankOption && tickSquare && tickBankInvoice
                ? `Send Square Link & Bank Invoice (A$${Number(amountInput || defaultAmount).toFixed(2)})`
                : supportsBankOption && tickBankInvoice
                  ? `Email Invoice with Bank Details (A$${Number(amountInput || defaultAmount).toFixed(2)})`
                  : link && !isExpired
                    ? "Generate New 30-Min Square Link & QR"
                    : `Generate Square Link & QR (A$${Number(amountInput || defaultAmount).toFixed(2)})`}
          </button>
        </div>
      )}
    </div>
  );
}
