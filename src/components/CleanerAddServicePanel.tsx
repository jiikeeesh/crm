"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  PlusCircle,
  CheckCircle2,
  Clock,
  Send,
  X,
  Sparkles,
} from "lucide-react";
import {
  WEBSITE_SERVICE_CATEGORIES,
  lookupWebsiteItemPriceExGst,
} from "@/lib/website-price-catalog";
import { cleanerAddJobServiceAction } from "@/actions/jobs";

export interface CleanerExtraServiceItem {
  id: string;
  serviceName: string;
  qty: number;
  unitPriceExGst: number | null;
  totalInclGst: number | null;
  status: string;
  notes: string | null;
}

interface CleanerAddServicePanelProps {
  jobId: string;
  existingExtras: CleanerExtraServiceItem[];
}

const CUSTOM_CATEGORY_VALUE = "__NEW_CUSTOM_SERVICE__";
const CUSTOM_SUB_VALUE = "__CUSTOM_SUB_SERVICE__";

export function CleanerAddServicePanel({
  jobId,
  existingExtras,
}: CleanerAddServicePanelProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedSubService, setSelectedSubService] = useState<string>("");
  const [customServiceName, setCustomServiceName] = useState<string>("");
  const [qty, setQty] = useState("1");
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "pending" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const currentCategoryGroup = useMemo(
    () =>
      WEBSITE_SERVICE_CATEGORIES.find((c) => c.category === selectedCategory) ||
      null,
    [selectedCategory]
  );

  const isCustomMode =
    selectedCategory === CUSTOM_CATEGORY_VALUE ||
    selectedSubService === CUSTOM_SUB_VALUE;

  const effectiveServiceName = useMemo(() => {
    if (isCustomMode) {
      return customServiceName.trim();
    }
    return selectedSubService.trim();
  }, [isCustomMode, customServiceName, selectedSubService]);

  const qtyNum = Math.max(1, Math.min(99, Math.round(Number(qty) || 1)));

  const matchedPriceExGst = useMemo(
    () =>
      effectiveServiceName
        ? lookupWebsiteItemPriceExGst(effectiveServiceName)
        : null,
    [effectiveServiceName]
  );

  const previewInclGst =
    matchedPriceExGst !== null
      ? Number((matchedPriceExGst * qtyNum * 1.1).toFixed(2))
      : null;

  const handleCategoryChange = (val: string) => {
    setSelectedCategory(val);
    setSelectedSubService("");
    setCustomServiceName("");
    setFeedback(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveServiceName) return;
    setFeedback(null);

    const finalLabel =
      isCustomMode &&
      selectedCategory &&
      selectedCategory !== CUSTOM_CATEGORY_VALUE
        ? `${selectedCategory} — ${effectiveServiceName}`
        : effectiveServiceName;

    startTransition(async () => {
      const res = await cleanerAddJobServiceAction({
        jobId,
        serviceName: finalLabel,
        qty: qtyNum,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error || "Could not add extra service.",
        });
        return;
      }

      setFeedback({
        type: res.status === "AUTO_PRICED" ? "success" : "pending",
        text: res.message || "Extra service saved.",
      });
      setSelectedCategory("");
      setSelectedSubService("");
      setCustomServiceName("");
      setQty("1");
      setNotes("");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#0a6c7a]" />
          Extra On-Site Services
          {existingExtras.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#e9f6f8] text-[#0a6c7a] text-[10px] font-bold">
              {existingExtras.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setFeedback(null);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] text-white text-[11px] font-semibold transition cursor-pointer"
        >
          {open ? (
            <>
              <X className="w-3 h-3" />
              Close
            </>
          ) : (
            <>
              <PlusCircle className="w-3 h-3" />
              Add Service
            </>
          )}
        </button>
      </div>

      {/* Existing Added Services List */}
      {existingExtras.length > 0 && (
        <div className="space-y-1.5">
          {existingExtras.map((item) => {
            const isPendingPrice = item.status === "PENDING_PRICE";
            return (
              <div
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                  isPendingPrice
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-white border-emerald-200 text-slate-800"
                }`}
              >
                <div className="min-w-0">
                  <span className="font-semibold">
                    {item.qty}× {item.serviceName}
                  </span>
                  {item.notes && (
                    <span className="text-slate-500"> — {item.notes}</span>
                  )}
                </div>
                {isPendingPrice ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-800 shrink-0">
                    <Clock className="w-3 h-3" />
                    Awaiting Sales/Admin Price
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    +A${Number(item.totalInclGst || 0).toFixed(2)} incl. GST
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`text-xs px-3 py-2 rounded-lg border font-medium ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : feedback.type === "pending"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 2-Step Service -> Sub-Service (or Create New Service) Form */}
      {open && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5"
        >
          {/* Step 1: Select Main Service Category or Create New Service */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              1. Service Category *
            </label>
            <select
              required
              value={selectedCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
            >
              <option value="">— Select a Service —</option>
              {WEBSITE_SERVICE_CATEGORIES.map((group) => (
                <option key={group.category} value={group.category}>
                  {group.category} ({group.items.length})
                </option>
              ))}
              <option value={CUSTOM_CATEGORY_VALUE}>
                + Create New Custom Service (Not on Website)
              </option>
            </select>
          </div>

          {/* Step 2: Select Sub-Service inside the chosen Service */}
          {currentCategoryGroup && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                2. Sub-Service (Website Price List) *
              </label>
              <select
                required
                value={selectedSubService}
                onChange={(e) => setSelectedSubService(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
              >
                <option value="">— Select Sub-Service —</option>
                {currentCategoryGroup.items.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name} — A${item.priceExGst.toFixed(2)} ex. GST
                  </option>
                ))}
                <option value={CUSTOM_SUB_VALUE}>
                  + Other / Custom Sub-Service (Request Price)
                </option>
              </select>
            </div>
          )}

          {/* Custom / New Service Name Input */}
          {isCustomMode && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {selectedCategory === CUSTOM_CATEGORY_VALUE
                  ? "New Service Name *"
                  : "Custom Sub-Service Name *"}
              </label>
              <input
                type="text"
                required
                value={customServiceName}
                onChange={(e) => setCustomServiceName(e.target.value)}
                placeholder="e.g. Chandelier cleaning, High ceiling cobweb detail..."
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Qty
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                On-Site Note (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Customer requested extra oven & wall marks removal on site"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Live Website Price Detection Preview */}
          {effectiveServiceName && (
            <div
              className={`rounded-lg px-2.5 py-2 text-[11px] border ${
                matchedPriceExGst !== null
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-900"
              }`}
            >
              {matchedPriceExGst !== null ? (
                <span>
                  <strong>Website Price Found:</strong> A$
                  {matchedPriceExGst.toFixed(2)} ex. GST × {qtyNum} ={" "}
                  <strong>+A${previewInclGst?.toFixed(2)} incl. GST</strong>{" "}
                  (added to job total now; customer quotation/invoice is sent
                  only after the job finishes).
                </span>
              ) : (
                <span>
                  <strong>No website price found:</strong> Sales &amp; Admin
                  will be notified in-app and emailed to set the updated price
                  (customer quotation/invoice is only sent after the job
                  finishes).
                </span>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || !effectiveServiceName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {matchedPriceExGst !== null ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isPending
                    ? "Adding..."
                    : `Add Automatically (+A$${previewInclGst?.toFixed(2)})`}
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  {isPending
                    ? "Sending..."
                    : "Send Price Request to Sales & Admin"}
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
