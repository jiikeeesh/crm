"use client";

import { useState, useTransition } from "react";
import {
  PhoneCall,
  MessageSquare,
  Copy,
  Check,
  ExternalLink,
  X,
  Send,
  Smartphone,
} from "lucide-react";
import { logRingotelActivityAction } from "@/actions/leads";

interface RingotelDialerActionsProps {
  leadId: string;
  customerName: string;
  phone: string;
  dialablePhone: string;
  serviceType: string;
  address: string;
  quotedAmount: number;
  webAppUrl: string;
  canCall?: boolean;
  canSms?: boolean;
}

export function RingotelDialerActions({
  leadId,
  customerName,
  phone,
  dialablePhone,
  serviceType,
  address,
  quotedAmount,
  webAppUrl,
  canCall = true,
  canSms = true,
}: RingotelDialerActionsProps) {
  const firstName = customerName.trim().split(/\s+/)[0] || "there";
  const quoteText =
    quotedAmount > 0 ? `$${quotedAmount.toFixed(2)} (incl. GST)` : "your quote";

  const templates = [
    {
      id: "thank_you",
      label: "Lead Thank You",
      body: `Hi ${firstName}, thank you for contacting Squeaky Kleaners! We have received your enquiry for ${serviceType} and our Sydney team will be in touch shortly. Need us sooner? Call 02 9070 3139.`,
    },
    {
      id: "quote_emailed",
      label: "Quote Sent to Email",
      body: `Hi ${firstName}, we have just sent your Squeaky Kleaners quote for ${serviceType} (${quoteText}) to your email. Please check your inbox or spam folder and click "Proceed Further" to lock in your booking! — Squeaky Kleaners`,
    },
    {
      id: "follow_up",
      label: "Lead Follow-Up",
      body: `Hi ${firstName}, just following up on your ${serviceType} enquiry at ${address} with Squeaky Kleaners! Did you have any questions about your quote or preferred date? Reply here or call 02 9070 3139.`,
    },
    {
      id: "job_thanks",
      label: "Job Completed Thank You",
      body: `Hi ${firstName}, thank you for choosing Squeaky Kleaners for your ${serviceType}! We hope everything looks spotless. If you have 30 seconds, we'd love a quick Google review: https://www.google.com/search?q=Squeaky+Kleaners+Sydney+reviews#lrd=0x237be1c91b098c6d:0x133779431bba3247,3,,,, — Squeaky Kleaners`,
    },
  ];

  const [smsOpen, setSmsOpen] = useState(false);
  const [message, setMessage] = useState(templates[0].body);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const copyText = async (text: string, which: "phone" | "msg") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "phone") {
        setCopiedPhone(true);
        window.setTimeout(() => setCopiedPhone(false), 1800);
      } else {
        setCopiedMsg(true);
        window.setTimeout(() => setCopiedMsg(false), 1800);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const logActivity = (channel: "CALL" | "SMS", noteText: string) => {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("leadId", leadId);
      fd.set("channel", channel);
      fd.set("message", noteText);
      await logRingotelActivityAction(fd);
      setStatusNotice(
        channel === "CALL"
          ? "Call logged to Lead Activity."
          : "SMS logged to Lead Activity."
      );
      window.setTimeout(() => setStatusNotice(null), 3000);
    });
  };

  const smsHref = `sms:${dialablePhone}?body=${encodeURIComponent(message)}`;
  const segments = Math.max(1, Math.ceil(message.length / 160));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {canCall && (
          <a
            href={`tel:${dialablePhone}`}
            onClick={() =>
              logActivity("CALL", "Initiated via Ringotel Click-to-Call")
            }
            title="Dials directly via Ringotel Desktop/Mobile (tel: handler) and logs call"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shadow-xs transition"
          >
            <PhoneCall className="w-3.5 h-3.5 text-[#f5b841]" />
            Call via Ringotel
          </a>
        )}

        {canSms && (
          <button
            type="button"
            onClick={() => setSmsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#07222b] hover:bg-[#0e3642] text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#f5b841]" />
            SMS via Ringotel
          </button>
        )}

        {statusNotice && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
            <Check className="w-3 h-3" />
            {statusNotice}
          </span>
        )}
      </div>

      {/* Ringotel SMS Composer Modal */}
      {smsOpen && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 crm-backdrop-in"
          onClick={() => setSmsOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden crm-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    Ringotel SMS — {customerName}
                  </div>
                  <div className="text-[11px] text-[#9ed6e0] font-mono flex items-center gap-2">
                    <span>{phone}</span>
                    <button
                      type="button"
                      onClick={() => copyText(dialablePhone || phone, "phone")}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[10px] font-sans cursor-pointer"
                    >
                      {copiedPhone ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy #
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSmsOpen(false)}
                aria-label="Close SMS composer"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {/* Quick Templates */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
                  Quick SMS Templates
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setMessage(tpl.body)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-[#e9f6f8] hover:text-[#0a6c7a] text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Editable SMS Body */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label className="font-semibold text-slate-700">
                    Message
                  </label>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {message.length} chars &bull; {segments} SMS
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  placeholder="Type your customer SMS..."
                />
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await copyText(message, "msg");
                    window.open(webAppUrl, "_blank", "noopener,noreferrer");
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold transition cursor-pointer"
                >
                  {copiedMsg ? (
                    <Check className="w-3.5 h-3.5 text-[#f5b841]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#f5b841]" />
                  )}
                  Copy SMS &amp; Open Ringotel
                  <ExternalLink className="w-3 h-3" />
                </button>

                <a
                  href={smsHref}
                  onClick={() => logActivity("SMS", message)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Open Device SMS App
                </a>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Save a record of this SMS in the CRM timeline:
                </span>
                <button
                  type="button"
                  disabled={isPending || !message.trim()}
                  onClick={() => {
                    logActivity("SMS", message.trim());
                    setSmsOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isPending ? "Saving..." : "Log SMS to Lead"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
