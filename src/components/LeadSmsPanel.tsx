"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Clock,
  Copy,
  History,
  MessageSquare,
  Send,
  Smartphone,
} from "lucide-react";
import { sendLeadCustomSmsAction } from "@/actions/leads";

export interface LeadSmsHistoryItem {
  id: string;
  source: "SMS_SYSTEM" | "ACTIVITY";
  eventLabel: string;
  status: string;
  message: string;
  sentBy?: string | null;
  createdAtFormatted: string;
}

interface LeadSmsPanelProps {
  leadId: string;
  customerName: string;
  phone: string;
  dialablePhone: string;
  serviceType: string;
  quotedAmount: number;
  canSend: boolean;
  history: LeadSmsHistoryItem[];
}

const COMPANY_SIGNATURE =
  "— Squeaky Kleaners Pty Ltd | 02 9070 3139 | squeakykleaners.com.au";

export function LeadSmsPanel({
  leadId,
  customerName,
  phone,
  dialablePhone,
  serviceType,
  quotedAmount,
  canSend,
  history,
}: LeadSmsPanelProps) {
  const router = useRouter();
  const firstName = customerName.trim().split(/\s+/)[0] || "there";
  const quoteText =
    quotedAmount > 0 ? `A$${quotedAmount.toFixed(2)} (incl. GST)` : "your quote";

  const quickReplies = [
    {
      label: "Follow-Up",
      text: `Hi ${firstName}, just following up on your ${serviceType} enquiry. Do you have any questions or a preferred date?`,
    },
    {
      label: "Quote Emailed",
      text: `Hi ${firstName}, we just emailed your ${serviceType} quote (${quoteText}). Please check your inbox/spam and click "Proceed Further" to lock in your booking!`,
    },
    {
      label: "Confirm Time",
      text: `Hi ${firstName}, confirming your ${serviceType} booking with us. Please reply YES to confirm access details.`,
    },
  ];

  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const trimmed = message.trim();
  const alreadyHasCompany =
    /squeaky\s*kleaners/i.test(trimmed) && /02\s*9070\s*3139/.test(trimmed);
  const fullPreview = trimmed
    ? alreadyHasCompany
      ? trimmed
      : `${trimmed}\n\n${COMPANY_SIGNATURE}`
    : "";
  const charCount = fullPreview.length;
  const segments = Math.max(1, Math.ceil(charCount / 160));
  const smsHref = fullPreview
    ? `sms:${dialablePhone}?body=${encodeURIComponent(fullPreview)}`
    : `sms:${dialablePhone}`;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || isPending) return;
    setFeedback(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("leadId", leadId);
      fd.set("message", trimmed);
      const res = await sendLeadCustomSmsAction(fd);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error || "Could not send SMS." });
      } else {
        setMessage("");
        setFeedback({
          type: "ok",
          text: "SMS sent/queued with Squeaky Kleaners signature & logged to history.",
        });
        router.refresh();
      }
    });
  };

  const handleCopy = async () => {
    if (!fullPreview) return;
    try {
      await navigator.clipboard.writeText(fullPreview);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#0a6c7a] shrink-0" />
            SMS Composer &amp; History
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            To: <strong className="text-slate-800">{customerName}</strong> •{" "}
            <span className="font-mono font-semibold text-[#0a6c7a]">{phone}</span>
          </p>
        </div>
        <span className="self-start sm:self-center inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-[11px] font-semibold text-[#0a6c7a]">
          {history.length} past SMS
        </span>
      </div>

      {/* Compose SMS Box (only type message — company details auto-added) */}
      {canSend && (
        <form
          onSubmit={handleSend}
          className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Quick insert:
            </span>
            {quickReplies.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setMessage(q.text)}
                className="px-2.5 py-1 rounded-full bg-white hover:bg-teal-50 border border-slate-300 hover:border-[#0a6c7a]/40 text-[11px] font-semibold text-slate-700 cursor-pointer"
              >
                {q.label}
              </button>
            ))}
          </div>

          <div>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={`Type your message to ${firstName}... (Squeaky Kleaners details are added automatically)`}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/30"
            />
            <div className="mt-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-500">
              <span className="bg-white border border-slate-200 rounded-md px-2 py-1 text-slate-600 font-medium break-words">
                Auto signature: <strong className="text-slate-800">{COMPANY_SIGNATURE}</strong>
              </span>
              {charCount > 0 && (
                <span className="font-mono shrink-0">
                  {charCount} chars • {segments} SMS
                </span>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`p-2.5 rounded-lg text-xs font-medium ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border border-rose-200 text-rose-700"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={smsHref}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#0a6c7a]" />
                Open in Phone / Ringotel
              </a>
              <button
                type="button"
                disabled={!fullPreview}
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Full SMS
                  </>
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={!trimmed || isPending}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {isPending ? "Sending..." : "Send SMS"}
            </button>
          </div>
        </form>
      )}

      {/* Past SMS History (Old SMS System + Automated + Manual CRM SMS) */}
      <div className="space-y-2.5">
        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-slate-500" />
          SMS History (Automated &amp; Past Messages)
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3">
            No SMS messages sent to {phone} yet.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {history.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-[#0a6c7a] font-bold">
                      {item.eventLabel}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold border ${
                        item.status === "SENT"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : item.status === "FAILED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.sentBy && (
                      <span className="text-slate-600 font-medium">
                        by {item.sentBy}
                      </span>
                    )}
                  </div>
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {item.createdAtFormatted}
                  </span>
                </div>
                <p className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                  {item.message}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
