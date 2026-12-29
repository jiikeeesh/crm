"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Clock,
  CheckCircle2,
  Trash2,
  DollarSign,
} from "lucide-react";
import {
  removeJobExtraServiceAction,
  staffPriceJobExtraServiceAction,
} from "@/actions/jobs";

export interface JobExtraServiceRow {
  id: string;
  serviceName: string;
  qty: number;
  unitPriceExGst: number | null;
  totalInclGst: number | null;
  status: string;
  notes: string | null;
  requestedByName: string;
  createdAt: string;
}

interface JobExtraServicesCardProps {
  jobId: string;
  items: JobExtraServiceRow[];
  canPrice: boolean;
}

export function JobExtraServicesCard({
  jobId,
  items,
  canPrice,
}: JobExtraServicesCardProps) {
  const router = useRouter();
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const item of items) {
      if (item.unitPriceExGst !== null) {
        init[item.id] = String(item.unitPriceExGst);
      }
    }
    return init;
  });
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  if (items.length === 0) return null;

  const pendingCount = items.filter((i) => i.status === "PENDING_PRICE").length;

  const handleSetPrice = (item: JobExtraServiceRow) => {
    const val = Number(priceInputs[item.id]);
    if (!Number.isFinite(val) || val <= 0) {
      setFeedback({
        type: "err",
        text: "Please enter a valid Excl. GST unit price greater than 0.",
      });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await staffPriceJobExtraServiceAction({
        extraServiceId: item.id,
        unitPriceExGst: val,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error || "Could not update price." });
      } else {
        setFeedback({ type: "ok", text: res.message || "Price updated." });
        router.refresh();
      }
    });
  };

  const handleRemove = (item: JobExtraServiceRow) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await removeJobExtraServiceAction(item.id);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error || "Could not remove service." });
      } else {
        setFeedback({
          type: "ok",
          text: `Removed "${item.serviceName}" from ${jobId}.`,
        });
        router.refresh();
      }
    });
  };

  return (
    <div
      className={`bg-white rounded-xl p-5 shadow-sm space-y-3 border ${
        pendingCount > 0 ? "border-amber-300" : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0a6c7a]" />
            Cleaner Added Extra Services ({items.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Services added on-site by the cleaner. Website catalog items are
            auto-priced; custom items need Sales or Admin pricing. Customer
            add-on quotation/invoice is only sent after the job finishes.
          </p>
        </div>
        {pendingCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            {pendingCount} Awaiting Price
          </span>
        )}
      </div>

      {feedback && (
        <div
          className={`text-xs px-3 py-2 rounded-lg border font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="space-y-2.5">
        {items.map((item) => {
          const isPendingPrice = item.status === "PENDING_PRICE";
          const rawVal = priceInputs[item.id] ?? "";
          const numVal = Number(rawVal);
          const previewIncl =
            Number.isFinite(numVal) && numVal > 0
              ? Number((numVal * item.qty * 1.1).toFixed(2))
              : null;

          return (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 space-y-2 ${
                isPendingPrice
                  ? "bg-amber-50/70 border-amber-200"
                  : "bg-slate-50/70 border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#0a6c7a]">
                      {item.id}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {item.qty}× {item.serviceName}
                    </span>
                    {isPendingPrice ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        Price Needed
                      </span>
                    ) : item.status === "AUTO_PRICED" ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Auto-Priced (Website)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-800 border border-cyan-200">
                        Priced by Staff
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Added by <strong>{item.requestedByName}</strong>
                    {item.notes ? ` • Note: ${item.notes}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!isPendingPrice && item.totalInclGst !== null && (
                    <div className="text-right">
                      <div className="text-xs font-bold text-emerald-700">
                        +A${item.totalInclGst.toFixed(2)} incl. GST
                      </div>
                      <div className="text-[10px] text-slate-500">
                        A${Number(item.unitPriceExGst || 0).toFixed(2)} ex. GST
                        / unit
                      </div>
                    </div>
                  )}
                  {canPrice && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRemove(item)}
                      title="Remove extra service"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {canPrice && isPendingPrice && (
                <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-amber-200/80">
                  <div className="w-44">
                    <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                      Unit Price — Excl. GST (AUD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={rawVal}
                      onChange={(e) =>
                        setPriceInputs((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="e.g. 95.00"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isPending || !previewIncl}
                    onClick={() => handleSetPrice(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    {isPending
                      ? "Saving..."
                      : previewIncl
                        ? `Save (+A$${previewIncl.toFixed(2)} incl. GST)`
                        : "Set Price & Update Total"}
                  </button>
                  <span className="text-[11px] text-amber-800 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Updates job total &amp; notifies cleaner
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
