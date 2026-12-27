"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Calendar,
  MapPin,
  Wallet,
  X,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import { respondToJobOfferSafeAction } from "@/actions/jobs";
import { triggerHaptic } from "@/lib/device-features";

interface CleanerAcceptJobButtonProps {
  jobId: string;
  serviceType: string;
  customerName: string;
  scheduledDate: string;
  scheduledTime?: string | null;
  serviceAddress: string;
  payoutFormatted: string;
}

export function CleanerAcceptJobButton({
  jobId,
  serviceType,
  customerName,
  scheduledDate,
  scheduledTime,
  serviceAddress,
  payoutFormatted,
}: CleanerAcceptJobButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmedCheck, setConfirmedCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const handleConfirmAccept = async () => {
    if (submitLockRef.current || !confirmedCheck) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    triggerHaptic("tap");

    try {
      const fd = new FormData();
      fd.set("jobId", jobId);
      fd.set("decision", "ACCEPT");
      const res = await respondToJobOfferSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not accept job.");
        submitLockRef.current = false;
        setSubmitting(false);
        router.refresh();
        return;
      }
      triggerHaptic("success");
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while accepting job. Please try again.");
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          triggerHaptic("tap");
          setConfirmedCheck(false);
          setError(null);
          setOpen(true);
        }}
        className="flex-1 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition cursor-pointer"
      >
        <CheckCircle2 className="w-4 h-4" />
        Accept Job
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => {
            if (!submitting) setOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in"
          >
            {/* Header */}
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </span>
                <div>
                  <div className="text-sm font-bold">
                    Confirm Job Acceptance
                  </div>
                  <div className="text-[11px] text-[#9ed6e0] font-mono">
                    {jobId} &bull; Double Verification
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Job Summary */}
            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900">
                    {serviceType}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono font-bold">
                    <Wallet className="w-3 h-3" />
                    {payoutFormatted}
                  </span>
                </div>
                <div className="text-slate-600">
                  Client: <strong className="text-slate-900">{customerName}</strong>
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                  <span className="font-semibold">
                    {scheduledDate} {scheduledTime || ""}
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0 mt-0.5" />
                  <span>{serviceAddress}</span>
                </div>
              </div>

              {/* Mandatory Double-Verification Checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmedCheck}
                  disabled={submitting}
                  onChange={(e) => setConfirmedCheck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0a6c7a] shrink-0"
                />
                <span>
                  I confirm I am available at this date &amp; time, have
                  reviewed the address and payout, and accept this job.
                </span>
              </label>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!confirmedCheck || submitting}
                  onClick={handleConfirmAccept}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Accepting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm &amp; Accept Job
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
