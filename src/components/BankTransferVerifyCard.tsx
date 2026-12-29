"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, ShieldCheck } from "lucide-react";
import { verifyBankTransferPaymentAction } from "@/actions/jobs";

interface BankTransferVerifyCardProps {
  jobId: string;
  remainingBalance: number;
  bankAccountName: string;
  bankBsb: string;
  bankAccountNumber?: string | null;
}

export function BankTransferVerifyCard({
  jobId,
  remainingBalance,
  bankAccountName,
  bankBsb,
  bankAccountNumber,
}: BankTransferVerifyCardProps) {
  const router = useRouter();
  const [amount, setAmount] = useState(remainingBalance.toFixed(2));
  const [bankReference, setBankReference] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmedInBank, setConfirmedInBank] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmedInBank) {
      setFeedback({
        type: "err",
        text: "Please tick the box confirming you checked the bank account and funds arrived.",
      });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await verifyBankTransferPaymentAction({
        jobId,
        amount: Number(amount),
        bankReference: bankReference.trim(),
        notes: notes.trim() || undefined,
      });
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: res.error || "Could not verify bank transfer.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: res.message || "Bank transfer verified.",
      });
      setBankReference("");
      setNotes("");
      setConfirmedInBank(false);
      router.refresh();
    });
  };

  return (
    <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
      <div>
        <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
          <Building2 className="w-4 h-4 text-amber-700 shrink-0" />
          Check &amp; Verify Bank Transfer
        </div>
        <p className="text-[11px] text-amber-900/80 mt-0.5">
          If the customer paid via bank transfer, check your bank statement and
          OK the transfer here to mark the balance Paid.
        </p>
      </div>

      <div className="bg-white border border-amber-200/80 rounded-lg px-3 py-2 text-[11px] space-y-0.5 text-slate-700">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Account Name</span>
          <span className="font-bold text-slate-900">{bankAccountName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">BSB</span>
          <span className="font-mono font-bold text-slate-900">{bankBsb}</span>
        </div>
        {bankAccountNumber && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Account #</span>
            <span className="font-mono font-bold text-slate-900">
              {bankAccountNumber}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span className="text-slate-500">Expected Reference</span>
          <span className="font-mono font-bold text-[#0a6c7a]">{jobId}</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {feedback.type === "ok" && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-amber-950 mb-1">
              Amount Received (AUD) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-bold border border-amber-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-amber-950 mb-1">
              Bank Ref / Receipt # *
            </label>
            <input
              type="text"
              required
              value={bankReference}
              onChange={(e) => setBankReference(e.target.value)}
              placeholder={`e.g. OSKO-${jobId.slice(-4)}`}
              className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
            />
          </div>
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional bank statement note (e.g. CommBank Osko received)"
          className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded-lg bg-white"
        />

        <label className="flex items-start gap-2 text-[11px] font-semibold text-amber-950 bg-white border border-amber-200 rounded-lg px-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmedInBank}
            onChange={(e) => setConfirmedInBank(e.target.checked)}
            className="mt-0.5 rounded border-amber-400 text-emerald-600"
          />
          <span>
            I checked the bank account and confirmed{" "}
            <strong>A${Number(amount || 0).toFixed(2)}</strong> has arrived.
          </span>
        </label>

        <button
          type="submit"
          disabled={isPending || !confirmedInBank || !bankReference.trim()}
          className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5"
        >
          <ShieldCheck className="w-4 h-4" />
          {isPending
            ? "Verifying Bank Transfer..."
            : `OK Bank Transfer & Mark Paid (A$${Number(amount || 0).toFixed(2)})`}
        </button>
      </form>
    </div>
  );
}
