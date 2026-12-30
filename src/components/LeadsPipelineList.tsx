"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bulkDeleteLeadsSafeAction } from "@/actions/deletions";
import { ConfirmModal } from "@/components/ConfirmModal";
import { getLeadSourceBadgeClass } from "@/lib/lead-sources";
import {
  DEPOSIT_STATUS_COLORS,
  LEAD_STATUS_COLORS,
  formatCurrency,
} from "@/lib/format";
import {
  CheckCircle2,
  CheckSquare,
  Clock,
  Mail,
  Square,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

export interface LeadPipelineRow {
  id: string;
  customerName: string;
  phone: string;
  serviceArea: string;
  serviceType: string;
  leadSource: string;
  quotedAmount: number;
  status: string;
  depositStatus: string;
  emailStatus?: "SENT" | "FAILED" | "QUEUED" | null;
  emailSentCount?: number;
  emailFailedCount?: number;
  emailError?: string | null;
  ownerName: string;
  convertedName: string | null;
  assistedName: string | null;
  nextFollowUpFormatted: string | null;
  isOverdue: boolean;
}

export function LeadsPipelineList({
  leads,
  canBulkDelete,
  paginationSlot,
}: {
  leads: LeadPipelineRow[];
  canBulkDelete: boolean;
  paginationSlot?: React.ReactNode;
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visibleIds = leads.map((l) => l.id);
  const activeSelected = selectedIds.filter((id) => visibleIds.includes(id));
  const allSelected =
    visibleIds.length > 0 && activeSelected.length === visibleIds.length;

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds([...visibleIds]);
    }
  };

  const handleBulkDelete = async () => {
    if (activeSelected.length === 0) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.set("leadIds", activeSelected.join(","));
      const res = await bulkDeleteLeadsSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not delete selected leads.");
      } else {
        setNotice(
          `Deleted ${res.deletedCount} lead${res.deletedCount === 1 ? "" : "s"} permanently.`
        );
        setSelectedIds([]);
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete selected leads."
      );
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="space-y-3">
      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {notice}
        </div>
      )}

      {/* Developer Bulk Action Bar */}
      {canBulkDelete && activeSelected.length > 0 && (
        <div className="bg-[#07222b] text-white rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#f5b841] text-[#07222b] font-bold">
              {activeSelected.length}
            </span>
            <span>
              lead{activeSelected.length === 1 ? "" : "s"} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition shadow-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected ({activeSelected.length})
            </button>
          </div>
        </div>
      )}

      {/* Mobile Select All toggle for Developer */}
      {canBulkDelete && leads.length > 0 && (
        <div className="md:hidden flex items-center justify-between px-1">
          <button
            type="button"
            onClick={toggleAll}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0a6c7a] cursor-pointer"
          >
            {allSelected ? (
              <CheckSquare className="w-4 h-4 text-[#0a6c7a]" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            {allSelected ? "Unselect All on Page" : "Select All on Page"}
          </button>
        </div>
      )}

      {/* Mobile Card View (< md) */}
      <div className="md:hidden space-y-3">
        {leads.map((lead) => {
          const checked = activeSelected.includes(lead.id);
          return (
            <div
              key={lead.id}
              className={`bg-white border rounded-xl p-4 shadow-sm space-y-3 transition ${
                checked ? "border-[#0a6c7a] ring-1 ring-[#0a6c7a]/30" : "border-slate-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  {canBulkDelete && (
                    <button
                      type="button"
                      onClick={() => toggleOne(lead.id)}
                      aria-label={`Select lead ${lead.id}`}
                      className="mt-0.5 text-slate-400 hover:text-[#0a6c7a] cursor-pointer shrink-0"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#0a6c7a]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  <Link href={`/leads/${lead.id}`} className="min-w-0">
                    <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                      {lead.id}
                    </span>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {lead.customerName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {lead.phone} • {lead.serviceArea}
                    </div>
                  </Link>
                </div>
                <Link href={`/leads/${lead.id}`} className="text-right shrink-0">
                  <div className="text-sm font-bold text-slate-900">
                    {formatCurrency(lead.quotedAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {lead.serviceType}
                  </div>
                </Link>
              </div>

              <Link href={`/leads/${lead.id}`} className="block space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getLeadSourceBadgeClass(
                      lead.leadSource
                    )}`}
                  >
                    {lead.leadSource}
                  </span>
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      LEAD_STATUS_COLORS[lead.status] ||
                      "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {lead.status.replace("_", " ")}
                  </span>
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      DEPOSIT_STATUS_COLORS[lead.depositStatus] ||
                      "bg-slate-100 text-slate-700"
                    }`}
                  >
                    Deposit: {lead.depositStatus.replace("_", " ")}
                  </span>
                  {lead.emailStatus && (
                    <span
                      title={lead.emailError || undefined}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        lead.emailStatus === "FAILED"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : lead.emailStatus === "SENT"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {lead.emailStatus === "FAILED" ? (
                        <XCircle className="w-3 h-3" />
                      ) : lead.emailStatus === "SENT" ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Mail className="w-3 h-3" />
                      )}
                      {lead.emailStatus === "FAILED"
                        ? "Mail Failed"
                        : lead.emailStatus === "SENT"
                          ? `Mail Sent${(lead.emailSentCount || 0) > 1 ? ` (${lead.emailSentCount})` : ""}`
                          : "Mail Queued"}
                    </span>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <div>
                    <span className="text-slate-400">Owner:</span>{" "}
                    {lead.ownerName}
                  </div>
                  {lead.nextFollowUpFormatted && (
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        lead.isOverdue ? "text-rose-600" : "text-slate-600"
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {lead.nextFollowUpFormatted}
                      {lead.isOverdue && " (Overdue)"}
                    </span>
                  )}
                </div>
              </Link>
            </div>
          );
        })}
        {leads.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-400">
            No leads match this filter.
          </div>
        )}
      </div>

      {/* Desktop Leads Table (md and up) */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              {canBulkDelete && (
                <th className="pl-4 pr-2 py-3 w-10">
                  <button
                    type="button"
                    onClick={toggleAll}
                    aria-label="Select all leads on this page"
                    className="flex items-center justify-center text-slate-400 hover:text-[#0a6c7a] cursor-pointer"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-4 h-4 text-[#0a6c7a]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
              )}
              <th className="px-4 py-3">Lead ID</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Service &amp; Quote</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">$100 Deposit</th>
              <th className="px-4 py-3">Attribution</th>
              <th className="px-4 py-3">Next Follow-Up</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {leads.map((lead) => {
              const checked = activeSelected.includes(lead.id);
              return (
                <tr
                  key={lead.id}
                  className={
                    checked ? "bg-[#f3f8f8]" : "hover:bg-slate-50"
                  }
                >
                  {canBulkDelete && (
                    <td className="pl-4 pr-2 py-3">
                      <button
                        type="button"
                        onClick={() => toggleOne(lead.id)}
                        aria-label={`Select lead ${lead.id}`}
                        className="flex items-center justify-center text-slate-400 hover:text-[#0a6c7a] cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-[#0a6c7a]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  )}
                  <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="hover:underline"
                    >
                      {lead.id}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="font-medium text-slate-900 hover:text-indigo-600"
                    >
                      {lead.customerName}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {lead.phone} • {lead.serviceArea}
                    </div>
                    <span
                      className={`mt-1 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getLeadSourceBadgeClass(
                        lead.leadSource
                      )}`}
                    >
                      {lead.leadSource}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {lead.serviceType}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatCurrency(lead.quotedAmount)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          LEAD_STATUS_COLORS[lead.status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {lead.status.replace("_", " ")}
                      </span>
                      {lead.emailStatus && (
                        <span
                          title={lead.emailError || undefined}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            lead.emailStatus === "FAILED"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : lead.emailStatus === "SENT"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {lead.emailStatus === "FAILED" ? (
                            <XCircle className="w-3 h-3" />
                          ) : lead.emailStatus === "SENT" ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Mail className="w-3 h-3" />
                          )}
                          {lead.emailStatus === "FAILED"
                            ? "Mail Failed"
                            : lead.emailStatus === "SENT"
                              ? `Mail Sent${(lead.emailSentCount || 0) > 1 ? ` (${lead.emailSentCount})` : ""}`
                              : "Mail Queued"}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        DEPOSIT_STATUS_COLORS[lead.depositStatus] ||
                        "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {lead.depositStatus.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 space-y-0.5">
                    <div>
                      <span className="text-slate-400">Owner:</span>{" "}
                      {lead.ownerName}
                    </div>
                    {lead.convertedName && (
                      <div>
                        <span className="text-slate-400">Converted:</span>{" "}
                        {lead.convertedName}
                      </div>
                    )}
                    {lead.assistedName && (
                      <div>
                        <span className="text-slate-400">Assisted:</span>{" "}
                        {lead.assistedName}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {lead.nextFollowUpFormatted ? (
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          lead.isOverdue ? "text-rose-600" : "text-slate-600"
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {lead.nextFollowUpFormatted}
                        {lead.isOverdue && " (Overdue)"}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {leads.length === 0 && (
              <tr>
                <td
                  colSpan={canBulkDelete ? 8 : 7}
                  className="px-4 py-8 text-center text-slate-400"
                >
                  No leads match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {paginationSlot}
      </div>

      {/* Branded Confirmation Popup (No browser console confirm) */}
      <ConfirmModal
        open={confirmOpen}
        title={`Delete ${activeSelected.length} Selected Lead${activeSelected.length === 1 ? "" : "s"}?`}
        description={`This will permanently delete ${activeSelected.length} lead${activeSelected.length === 1 ? "" : "s"} (${activeSelected.slice(0, 4).join(", ")}${activeSelected.length > 4 ? ` + ${activeSelected.length - 4} more` : ""}) along with any linked jobs, R2 photos, and activity logs. This action cannot be undone.`}
        confirmLabel={`Delete ${activeSelected.length} Lead${activeSelected.length === 1 ? "" : "s"}`}
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleBulkDelete()}
        onCancel={() => !deleting && setConfirmOpen(false)}
      />
    </div>
  );
}
