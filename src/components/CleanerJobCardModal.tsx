"use client";

import { useState } from "react";
import {
  Calendar,
  ExternalLink,
  FileText,
  MapPin,
  Phone,
  User,
  X,
} from "lucide-react";

export interface CleanerJobCardDetails {
  id: string;
  serviceType: string;
  statusLabel: string;
  statusClass: string;
  scheduledDate: string;
  scheduledTime?: string | null;
  serviceAddress: string;
  suburb?: string | null;
  clientName: string;
  clientPhone?: string | null;
  notes?: string | null;
  totalAmountFormatted: string;
  remainingBalanceFormatted: string;
  hasRemainingBalance: boolean;
  payoutFormatted: string;
}

export function CleanerJobCardButton({
  job,
  triggerLabel = "Open Job Card",
  compact = false,
}: {
  job: CleanerJobCardDetails;
  triggerLabel?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const fullLocation = [job.serviceAddress, job.suburb]
    .filter((v, i, arr) => v && (i === 0 || !arr[0]?.toLowerCase().includes(v.toLowerCase())))
    .join(", ");
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullLocation || job.serviceAddress)}`;
  const telHref = job.clientPhone
    ? `tel:${job.clientPhone.replace(/[^+\d]/g, "")}`
    : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] border border-[#bfe1e6] text-xs font-semibold cursor-pointer transition"
            : "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#07222b] hover:bg-[#0e3642] text-white text-xs font-semibold cursor-pointer transition"
        }
      >
        <FileText className="w-3.5 h-3.5" />
        {triggerLabel}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/15 text-[#f5b841]">
                    {job.id}
                  </span>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${job.statusClass}`}
                  >
                    {job.statusLabel}
                  </span>
                </div>
                <h3 className="text-lg font-bold mt-1.5 leading-snug">
                  {job.serviceType}
                </h3>
                <div className="text-xs text-teal-100/80 flex items-center gap-1.5 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-[#f5b841]" />
                  {job.scheduledDate} {job.scheduledTime || ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close job card"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto text-sm">
              {/* Client Details */}
              <div className="rounded-xl bg-[#f3f8f8] border border-[#cde0e3] p-4 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#0a6c7a]">
                  Client &amp; Location Details
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-[#cde0e3] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-[#0a6c7a]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500">Client Name</div>
                    <div className="font-bold text-slate-900">
                      {job.clientName}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#d9eaec]">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white border border-[#cde0e3] flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4 text-[#0a6c7a]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">
                        Phone Number
                      </div>
                      <div className="font-bold text-slate-900 font-mono">
                        {job.clientPhone || "Not provided"}
                      </div>
                    </div>
                  </div>
                  {telHref && (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </a>
                  )}
                </div>

                <div className="flex items-start justify-between gap-3 pt-2 border-t border-[#d9eaec]">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white border border-[#cde0e3] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4 text-[#0a6c7a]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">Location</div>
                      <div className="font-semibold text-slate-900 break-words">
                        {fullLocation || job.serviceAddress}
                      </div>
                    </div>
                  </div>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shrink-0"
                  >
                    Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Payment & Payout Summary */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-semibold uppercase text-emerald-700">
                    Your Payout
                  </div>
                  <div className="text-sm font-extrabold text-emerald-900 mt-0.5">
                    {job.payoutFormatted}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Job Total
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    {job.totalAmountFormatted}
                  </div>
                </div>
                <div
                  className={`p-3 rounded-xl border ${
                    job.hasRemainingBalance
                      ? "bg-amber-50 border-amber-200"
                      : "bg-emerald-50 border-emerald-200"
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-600">
                    Remaining
                  </div>
                  <div
                    className={`text-sm font-extrabold mt-0.5 ${
                      job.hasRemainingBalance
                        ? "text-rose-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {job.remainingBalanceFormatted}
                  </div>
                </div>
              </div>

              {/* Notes */}
              {job.notes && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-slate-800 space-y-1">
                  <div className="font-bold text-amber-950">Job Notes</div>
                  <div className="whitespace-pre-line">{job.notes}</div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
