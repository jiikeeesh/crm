"use client";

import { useActionState, useState } from "react";
import { sendContractAction } from "@/actions/contracts";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { CONTRACT_TEMPLATES, type ContractTemplateId } from "@/lib/contract-template";
import { Check, Copy, FileText, Send } from "lucide-react";

export function SendContractForm({
  allowedTemplates = ["COMPREHENSIVE"],
}: {
  allowedTemplates?: ContractTemplateId[];
}) {
  const sendableTemplates = allowedTemplates.filter(
    (t) =>
      t !== "ROLE_AGREEMENT" && t !== "STANDARD" && t !== "REMOTE_NEPAL"
  );
  const [state, action, pending] = useActionState(sendContractAction, undefined);
  const [copied, setCopied] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<ContractTemplateId>(
    sendableTemplates[0] || "COMPREHENSIVE"
  );

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="p-5 pt-2 border-t border-slate-100 space-y-4">
      {state?.error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {state.error}
        </div>
      )}

      {state?.created && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
          <div className="font-bold text-emerald-900">
            Contract {state.created.id} Sent to {state.created.recipientEmail}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 font-mono text-[11px] text-slate-800 break-all select-all">
              {state.created.contractUrl}
            </code>
            <button
              type="button"
              onClick={() => copyLink(state.created!.contractUrl)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </>
              )}
            </button>
          </div>
          <div
            className={`text-[11px] font-medium ${
              state.created.emailStatus === "SENT"
                ? "text-emerald-700"
                : "text-amber-800"
            }`}
          >
            {state.created.emailStatus === "SENT"
              ? `Contract signing email sent via Titan SMTP to ${state.created.recipientEmail}.`
              : `Email status: ${state.created.emailStatus}${
                  state.created.emailResponse
                    ? ` (${state.created.emailResponse})`
                    : ""
                }. You can also copy & share the unique link above directly.`}
          </div>
        </div>
      )}

      <form action={action} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-600">
            Contract Type *
          </label>
          {sendableTemplates.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              Your role does not currently have access to send any contract
              templates. Ask an Admin/Developer to grant access in Admin &rarr;
              Permissions &amp; Approvals.
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                sendableTemplates.length >= 3
                  ? "md:grid-cols-3"
                  : sendableTemplates.length === 2
                    ? "sm:grid-cols-2"
                    : ""
              } gap-2.5`}
            >
              {sendableTemplates.map((tplId) => {
                const tpl = CONTRACT_TEMPLATES[tplId];
                const active = selectedTemplate === tplId;
                return (
                  <label
                    key={tplId}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                      active
                        ? "bg-[#e9f6f8] border-[#0a6c7a] ring-1 ring-[#0a6c7a]/20"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="templateType"
                      value={tplId}
                      checked={active}
                      onChange={() => setSelectedTemplate(tplId)}
                      className="mt-0.5 accent-[#0a6c7a]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                        {tpl.label}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {tpl.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Recipient Email *
            </label>
            <input
              name="recipientEmail"
              type="email"
              required
              placeholder="contractor@example.com"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            {pending ? "Sending Contract..." : "Send Contract"}
          </button>
        </div>

        <details className="text-xs">
          <summary className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer select-none">
            Optional: Pre-fill role, pay rate or start date
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Role / Service Title
              </label>
              <input
                name="roleTitle"
                defaultValue="Subcontractor Cleaner"
                placeholder="Subcontractor Cleaner"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Payment Structure
              </label>
              <select
                name="payType"
                defaultValue="PERCENTAGE"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="PERCENTAGE">Percentage per job (%)</option>
                <option value="FIXED">Fixed agreed rate (A$)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Agreed Rate (% or A$)
              </label>
              <input
                name="payRate"
                type="number"
                step="0.01"
                min="0"
                defaultValue="35"
                placeholder="35"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Start Date
              </label>
              <ModernDatePicker
                name="startDate"
                mode="date"
                placeholder="Select start date"
              />
            </div>
          </div>
        </details>

        <p className="text-xs text-slate-500">
          Only the recipient&apos;s email is needed. They will fill in their own
          Full Legal Name, ABN, Address, Phone, and sign digitally online.
        </p>
      </form>
    </div>
  );
}
