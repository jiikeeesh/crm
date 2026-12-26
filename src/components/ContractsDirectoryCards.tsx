"use client";

import { useState } from "react";
import { ContractRowActions } from "@/components/ContractRowActions";
import { NativeShareButton } from "@/components/NativeShareButton";
import { FileSignature, Pencil, X } from "lucide-react";

export interface ContractCardItem {
  id: string;
  templateType: string;
  templateShortLabel: string;
  templateLabel: string;
  recipientName: string;
  recipientEmail: string;
  roleTitle: string;
  paySummary: string;
  startDate: string | null;
  status: string;
  statusLabel: string;
  statusCls: string;
  sentByLabel: string;
  sentAtFormatted: string;
  signedAtFormatted: string | null;
  contractUrl: string;
  importedUserLabel: string | null;
}

export function ContractsDirectoryCards({
  contracts,
  canDelete,
}: {
  contracts: ContractCardItem[];
  canDelete: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeContract = activeId
    ? contracts.find((c) => c.id === activeId) || null
    : null;

  if (contracts.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-400">
        No contracts visible for your role yet. Send one above to get started.
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 crm-stagger">
        {contracts.map((c) => (
          <div
            key={c.id}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs hover:shadow-md flex flex-col justify-between gap-4 hover:border-[#0a6c7a]/40 crm-card-lift"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FileSignature className="w-4 h-4 text-[#0a6c7a] shrink-0" />
                    <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                      {c.id}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700">
                      {c.templateShortLabel}
                    </span>
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-1 truncate">
                    {c.recipientName || "Awaiting Contractor Details"}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {c.recipientEmail}
                  </div>
                </div>
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${c.statusCls}`}
                >
                  {c.statusLabel}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2.5 py-1 rounded-lg bg-[#f3f8f8] border border-[#cde0e3] font-semibold text-[#07222b]">
                  {c.roleTitle}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-700">
                  {c.paySummary}
                </span>
                {c.importedUserLabel && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-800">
                    Staff: {c.importedUserLabel}
                  </span>
                )}
              </div>

              <div className="text-[11px] text-slate-500">
                Sent by <strong className="text-slate-700">{c.sentByLabel}</strong>{" "}
                &bull; {c.sentAtFormatted}
                {c.signedAtFormatted ? ` • Signed: ${c.signedAtFormatted}` : ""}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveId(c.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                Manage Contract
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Manage Contract Modal */}
      {activeContract && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => setActiveId(null)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col crm-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/15 text-[#f5b841]">
                    {activeContract.id}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-teal-100 text-[11px] font-semibold">
                    {activeContract.templateLabel}
                  </span>
                </div>
                <h3 className="text-lg font-bold mt-1">
                  {activeContract.recipientName || "Awaiting Contractor Details"}
                </h3>
                <div className="text-xs text-teal-100/80">
                  {activeContract.recipientEmail} &bull; {activeContract.roleTitle}{" "}
                  &bull; {activeContract.paySummary}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                <div>
                  Sent by <strong>{activeContract.sentByLabel}</strong> on{" "}
                  {activeContract.sentAtFormatted}
                  {activeContract.signedAtFormatted
                    ? ` • Signed ${activeContract.signedAtFormatted}`
                    : ""}
                </div>
                <div className="flex items-center gap-2">
                  <NativeShareButton
                    title={`Squeaky Kleaners — ${activeContract.templateLabel}`}
                    text={`Hi ${activeContract.recipientName || ""}, please review and sign your Squeaky Kleaners agreement:`}
                    url={activeContract.contractUrl}
                    label="Share Link"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#07222b] hover:bg-[#0e3642] text-white text-[11px] font-semibold cursor-pointer"
                  />
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${activeContract.statusCls}`}
                  >
                    {activeContract.statusLabel}
                  </span>
                </div>
              </div>

              <ContractRowActions
                contractId={activeContract.id}
                contractUrl={activeContract.contractUrl}
                status={activeContract.status}
                templateType={activeContract.templateType}
                canDelete={canDelete}
                importedUserLabel={activeContract.importedUserLabel}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
