"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendLeadQuoteInvoiceSafeAction } from "@/actions/leads";
import { CheckCircle2, Mail } from "lucide-react";

export function LeadQuoteInvoiceForm({
  leadId,
  defaultAmount,
  hasEmail,
  alreadySent,
}: {
  leadId: string;
  defaultAmount: number;
  hasEmail: boolean;
  alreadySent: boolean;
}) {
  const router = useRouter();
  const [stripeQuoteId, setStripeQuoteId] = useState("");
  const [quotedAmount, setQuotedAmount] = useState(
    defaultAmount > 0 ? String(defaultAmount) : ""
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    setSentNotice(null);
    try {
      const fd = new FormData();
      fd.set("leadId", leadId);
      if (stripeQuoteId.trim()) {
        fd.set("stripeQuoteId", stripeQuoteId.trim());
      }
      fd.set("quotedAmount", quotedAmount);
      const res = await sendLeadQuoteInvoiceSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not send quote.");
      } else {
        setSentNotice(
          "Official Squeaky Kleaners Quote PDF emailed to customer with approval link!"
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
          Total Quote Amount (AUD)
        </label>
        <input
          type="number"
          step="0.01"
          min="1"
          required={!stripeQuoteId.trim()}
          value={quotedAmount}
          onChange={(e) => setQuotedAmount(e.target.value)}
          placeholder="e.g. 450.00"
          className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
        />
      </div>
      <button
        type="submit"
        disabled={!hasEmail || sending}
        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg cursor-pointer"
      >
        <Mail className="w-3.5 h-3.5" />
        {sending
          ? "Creating & Sending Quote PDF..."
          : alreadySent
            ? "Resend Quote PDF"
            : "Send Quote PDF"}
      </button>
      {!hasEmail && (
        <div className="text-[11px] text-rose-600">
          Add a customer email address to this lead first to send the quote.
        </div>
      )}
    </form>
  );
}
