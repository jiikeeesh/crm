"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deletePaymentSafeAction } from "@/actions/finance";
import { AlertTriangle, Trash2, X } from "lucide-react";

interface DeletePaymentButtonProps {
  paymentId: string;
  amountFormatted: string;
  kindLabel: string;
  methodLabel: string;
  variant?: "mobile" | "desktop";
}

export function DeletePaymentButton({
  paymentId,
  amountFormatted,
  kindLabel,
  methodLabel,
  variant = "desktop",
}: DeletePaymentButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canConfirm =
    checked && confirmText.trim().toUpperCase() === "DELETE" && !deleting;

  const closeModal = () => {
    if (deleting) return;
    setOpen(false);
    setChecked(false);
    setConfirmText("");
    setError(null);
  };

  const handleConfirmDelete = async () => {
    if (!canConfirm) return;
    setDeleting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("paymentId", paymentId);
      const res = await deletePaymentSafeAction(fd);
      if (!res.ok) {
        setError(res.error || "Could not delete payment record.");
      } else {
        setOpen(false);
        setChecked(false);
        setConfirmText("");
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete payment record."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          variant === "mobile"
            ? "inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded cursor-pointer"
            : "inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
        }
      >
        <Trash2 className="w-3 h-3" />
        Delete
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
          onClick={closeModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="p-2 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-rose-950">
                    Double Verification — Delete Payment
                  </h3>
                  <p className="text-[11px] text-rose-700 mt-0.5">
                    Locked ledger records affect job balances &amp; Square/Cash
                    accounting totals.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={deleting}
                className="text-rose-400 hover:text-rose-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment ID</span>
                  <span className="font-mono font-bold text-slate-900">
                    {paymentId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount</span>
                  <span className="font-bold text-rose-700">
                    {amountFormatted}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Type &amp; Method</span>
                  <span className="font-semibold text-slate-800">
                    {kindLabel} • {methodLabel}
                  </span>
                </div>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {error}
                </div>
              )}

              {/* Verification Step 1 */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="text-slate-700 leading-relaxed">
                  <strong>Step 1:</strong> I confirm this locked payment record (
                  <code className="font-mono">{paymentId}</code>) should be
                  permanently deleted and totals recalculated.
                </span>
              </label>

              {/* Verification Step 2 */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  <strong>Step 2:</strong> Type{" "}
                  <code className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-mono">
                    DELETE
                  </code>{" "}
                  to unlock permanent deletion
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type DELETE here"
                  autoComplete="off"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? "Deleting..." : "Permanently Delete Payment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
