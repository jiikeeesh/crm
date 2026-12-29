"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendLeadQuoteInvoiceSafeAction } from "@/actions/leads";
import { CheckCircle2, Mail, MessageSquare } from "lucide-react";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmt(n: number): string {
  return `A$${n.toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function LeadQuoteInvoiceForm({
  leadId,
  defaultAmount,
  hasEmail,
  hasPhone = false,
  alreadySent,
}: {
  leadId: string;
  /** Stored lead.quotedAmount (Incl. GST) */
  defaultAmount: number;
  hasEmail: boolean;
  hasPhone?: boolean;
  alreadySent: boolean;
}) {
  const router = useRouter();
  const [stripeQuoteId, setStripeQuoteId] = useState("");
  // Input is Excl. GST (non-GST service price); converted from stored Incl. GST
  const [exGstInput, setExGstInput] = useState(
    defaultAmount > 0 ? String(round2(defaultAmount / 1.1)) : ""
  );
  const [sendEmail, setSendEmail] = useState(hasEmail);
  const [sendSms, setSendSms] = useState(hasPhone);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const parsedEx = Number(exGstInput);
  const validEx = Number.isFinite(parsedEx) && parsedEx > 0 ? round2(parsedEx) : 0;
  const gstAmount = round2(validEx * 0.1);
  const inclGstTotal = round2(validEx + gstAmount);

  const activeEmail = sendEmail && hasEmail;
  const activeSms = sendSms && hasPhone;
  const canSubmit = (activeEmail || activeSms) && !sending;

  const channelLabel =
    activeEmail && activeSms
      ? "Email + SMS"
      : activeEmail
        ? "Email (PDF)"
        : activeSms
          ? "SMS"
          : "Select Channel";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSending(true);
    setError(null);
    setSentNotice(null);
    try {
      const fd = new FormData();
      fd.set("leadId", leadId);
      fd.set("sendEmail", activeEmail ? "true" : "false");
      fd.set("sendSms", activeSms ? "true" : "false");
      if (stripeQuoteId.trim()) {
        fd.set("stripeQuoteId", stripeQuoteId.trim());
      }
      if (validEx > 0) {
        fd.set("quotedAmount", inclGstTotal.toFixed(2));
      }
      const res = await sendLeadQuoteInvoiceSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not send quote.");
      } else {
        setSentNotice(
          `Quote sent via ${channelLabel} (${fmt(validEx)} ex. GST + ${fmt(gstAmount)} GST = ${fmt(inclGstTotal)} incl. GST)!`
        );
        setStripeQuoteId("");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send quote."
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5 pt-1">
      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
          {error}
        </div>
      )}
      {sentNotice && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          {sentNotice}
        </div>
      )}
      <div>
        <label className="block text-[11px] font-medium text-slate-600 mb-1">
          Square Invoice ID{" "}
          <span className="text-slate-400 font-normal">
            (optional — paste <code>inv:0-...</code> from Square, or leave blank
            to send Squeaky Kleaners Quote PDF)
          </span>
        </label>
        <input
          value={stripeQuoteId}
          onChange={(e) => setStripeQuoteId(e.target.value)}
          placeholder="inv:0-Ch... (optional)"
          className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
        />
      </div>
      <div>
        <label className="block text-[11px] font-medium text-slate-600 mb-1">
          Quote Amount — Excl. GST (AUD)
        </label>
        <input
          type="number"
          step="0.01"
          min="1"
          required={!stripeQuoteId.trim()}
          value={exGstInput}
          onChange={(e) => setExGstInput(e.target.value)}
          placeholder="e.g. 350.00 (before GST)"
          className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
        />
        <div className="mt-2 rounded-lg bg-[#f3f8f8] border border-[#cde0e3] px-3 py-2 grid grid-cols-3 gap-2 text-[11px]">
          <div>
            <div className="text-[10px] text-slate-500 font-medium">
              Excl. GST
            </div>
            <div className="font-bold text-slate-800">{fmt(validEx)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 font-medium">
              GST (10%)
            </div>
            <div className="font-bold text-slate-700">+ {fmt(gstAmount)}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-[#0a6c7a] font-semibold">
              Incl. GST
            </div>
            <div className="font-extrabold text-[#07222b]">
              {fmt(inclGstTotal)}
            </div>
          </div>
        </div>
      </div>
      {/* Delivery Channel Selection (Manual: Email, SMS, or Both) */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <label
          className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition ${
            activeEmail
              ? "bg-teal-50 border-[#0a6c7a] text-[#07222b]"
              : "bg-white border-slate-200 text-slate-600"
          } ${!hasEmail ? "opacity-50 cursor-not-allowed" : ""}`}
        >
          <input
            type="checkbox"
            checked={activeEmail}
            disabled={!hasEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#0a6c7a]"
          />
          <Mail className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
          <span>Email (PDF)</span>
        </label>

        <label
          className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition ${
            activeSms
              ? "bg-teal-50 border-[#0a6c7a] text-[#07222b]"
              : "bg-white border-slate-200 text-slate-600"
          } ${!hasPhone ? "opacity-50 cursor-not-allowed" : ""}`}
        >
          <input
            type="checkbox"
            checked={activeSms}
            disabled={!hasPhone}
            onChange={(e) => setSendSms(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#0a6c7a]"
          />
          <MessageSquare className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
          <span>SMS (Details)</span>
        </label>
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer"
      >
        {activeEmail ? (
          <Mail className="w-3.5 h-3.5" />
        ) : (
          <MessageSquare className="w-3.5 h-3.5" />
        )}
        {sending
          ? `Sending via ${channelLabel}...`
          : alreadySent
            ? `Resend Quote (${channelLabel})`
            : `Send Quote (${channelLabel})`}
      </button>
      {!hasEmail && !hasPhone && (
        <div className="text-[11px] text-rose-600">
          Add a customer email or phone number to this lead first to send the quote.
        </div>
      )}
    </form>
  );
}
