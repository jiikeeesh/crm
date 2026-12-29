"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  approveRefundRequestSafeAction,
  rejectRefundRequestSafeAction,
  submitRefundSafeAction,
} from "@/actions/refunds";
import { AlertTriangle, CheckCircle2, RotateCcw, X, XCircle } from "lucide-react";

interface RefundPaymentButtonProps {
  paymentId: string;
  maxRefundAmount: number;
  kindLabel: string;
  methodLabel: string;
  isOnlinePayment: boolean;
  canDirectApprove: boolean;
  disabledReason?: string | null;
  compact?: boolean;
}

export function RefundPaymentButton({
  paymentId,
  maxRefundAmount,
  kindLabel,
  methodLabel,
  isOnlinePayment,
  canDirectApprove,
  disabledReason,
  compact = false,
}: RefundPaymentButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(maxRefundAmount.toFixed(2));
  const [reason, setReason] = useState("");
  const [skipSquareApi, setSkipSquareApi] = useState(false);
  const [checked, setChecked] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const parsedAmount = Number(amount);
  const canConfirm =
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= maxRefundAmount + 0.001 &&
    reason.trim().length >= 3 &&
    checked &&
    confirmText.trim().toUpperCase() === "REFUND" &&
    !submitting;

  const closeModal = () => {
    if (submitting) return;
    setOpen(false);
    setChecked(false);
    setConfirmText("");
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("paymentId", paymentId);
      fd.set("amount", parsedAmount.toFixed(2));
      fd.set("reason", reason.trim());
      if (skipSquareApi) fd.set("skipSquareApi", "true");
      const res = await submitRefundSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not process refund.");
      } else {
        setSuccessMsg(res.message || "Refund submitted.");
        router.refresh();
        setTimeout(() => {
          setOpen(false);
          setChecked(false);
          setConfirmText("");
          setReason("");
          setSuccessMsg(null);
        }, 900);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process refund.");
    } finally {
      setSubmitting(false);
    }
  };

  if (disabledReason) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
        {disabledReason}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAmount(maxRefundAmount.toFixed(2));
          setOpen(true);
        }}
        className={
          compact
            ? "inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold cursor-pointer"
            : "inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
        }
      >
        <RotateCcw className="w-3 h-3" />
        {canDirectApprove ? "Refund" : "Request Refund"}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          onClick={closeModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    Double Confirmation —{" "}
                    {canDirectApprove ? "Issue Payment Refund" : "Request Refund Approval"}
                  </h3>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    {canDirectApprove
                      ? "Refunds adjust the locked ledger, job balance, and Square/Cash accounting."
                      : "This refund request will be sent to Admin (Owner) or Developer for approval."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                className="text-amber-500 hover:text-amber-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment ID</span>
                  <span className="font-mono font-bold text-slate-900">{paymentId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Type &amp; Method</span>
                  <span className="font-semibold text-slate-700">
                    {kindLabel} • {methodLabel}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Max Refundable</span>
                  <span className="font-bold text-emerald-700">
                    A${maxRefundAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Refund Amount (AUD, incl. GST) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={maxRefundAmount}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Refund Reason *
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Customer cancelled within policy / duplicate charge / deposit refund..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                {canDirectApprove && isOnlinePayment && (
                  <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipSquareApi}
                      onChange={(e) => setSkipSquareApi(e.target.checked)}
                      className="mt-0.5 accent-[#0a6c7a]"
                    />
                    <span>
                      Record in CRM ledger only (skip Square API — tick if already refunded in Square Dashboard)
                    </span>
                  </label>
                )}
              </div>

              {/* Double Confirmation Step 1 */}
              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 accent-amber-700"
                />
                <span className="text-[11px] text-amber-950 font-medium">
                  Step 1: I have verified the refund amount (A$
                  {Number.isFinite(parsedAmount) ? parsedAmount.toFixed(2) : "0.00"}) and reason.
                </span>
              </label>

              {/* Double Confirmation Step 2 */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Step 2: Type <span className="font-mono text-rose-700">REFUND</span> to confirm *
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type REFUND"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canConfirm}
                  className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {submitting
                    ? "Processing..."
                    : canDirectApprove
                      ? "Confirm & Issue Refund"
                      : "Submit Refund Request"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

interface ReviewRefundRequestButtonsProps {
  requestId: string;
  paymentId: string;
  amount: number;
  reason: string;
  requestedByName: string;
  isOnlinePayment: boolean;
}

export function ReviewRefundRequestButtons({
  requestId,
  paymentId,
  amount,
  reason,
  requestedByName,
  isOnlinePayment,
}: ReviewRefundRequestButtonsProps) {
  const router = useRouter();
  const [openApprove, setOpenApprove] = useState(false);
  const [checked, setChecked] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [skipSquareApi, setSkipSquareApi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canApproveConfirm =
    checked && confirmText.trim().toUpperCase() === "REFUND" && !busy;

  const handleApprove = async () => {
    if (!canApproveConfirm) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("requestId", requestId);
      fd.set("reviewNotes", reviewNotes.trim());
      if (skipSquareApi) fd.set("skipSquareApi", "true");
      const res = await approveRefundRequestSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not approve refund.");
      } else {
        setOpenApprove(false);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve refund.");
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("requestId", requestId);
      fd.set("reviewNotes", "Rejected by Admin / Developer");
      const res = await rejectRefundRequestSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not reject request.");
      } else {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setOpenApprove(true)}
        disabled={busy}
        className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer"
      >
        <CheckCircle2 className="w-3.5 h-3.5" />
        Approve Refund
      </button>
      <button
        type="button"
        onClick={handleReject}
        disabled={busy}
        className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
      >
        <XCircle className="w-3.5 h-3.5" />
        Reject
      </button>

      {error && !openApprove && (
        <span className="text-[11px] text-rose-600 font-medium">{error}</span>
      )}

      {openApprove && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          onClick={() => !busy && setOpenApprove(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-emerald-950">
                  Double Confirmation — Approve Refund ({requestId})
                </h3>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Requested by {requestedByName} for payment {paymentId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !busy && setOpenApprove(false)}
                className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Refund Amount</span>
                  <span className="font-bold text-rose-700">A${amount.toFixed(2)} AUD</span>
                </div>
                <div>
                  <span className="text-slate-500">Reason: </span>
                  <span className="font-medium text-slate-800">{reason}</span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Admin Review Note (optional)
                </label>
                <input
                  type="text"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Optional approval note..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {isOnlinePayment && (
                <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipSquareApi}
                    onChange={(e) => setSkipSquareApi(e.target.checked)}
                    className="mt-0.5 accent-[#0a6c7a]"
                  />
                  <span>
                    Record in CRM ledger only (skip Square API — tick if already refunded in Square Dashboard)
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 accent-amber-700"
                />
                <span className="text-[11px] text-amber-950 font-medium">
                  Step 1: I confirm approving this A${amount.toFixed(2)} refund and updating the payment ledger.
                </span>
              </label>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Step 2: Type <span className="font-mono text-rose-700">REFUND</span> to approve *
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type REFUND"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setOpenApprove(false)}
                  disabled={busy}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={!canApproveConfirm}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {busy ? "Processing..." : "Approve & Issue Refund"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
