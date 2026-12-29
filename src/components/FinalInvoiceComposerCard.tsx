"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { sendCustomFinalJobInvoiceAction } from "@/actions/jobs";
import { WEBSITE_SERVICE_CATEGORIES } from "@/lib/website-price-catalog";

const CUSTOM_CATEGORY_VALUE = "__OTHER_CUSTOM_SERVICE__";
const CUSTOM_SUB_VALUE = "__OTHER_CUSTOM_SUB__";

export interface EditableInvoiceLine {
  description: string;
  subtitle?: string;
  qty: number;
  rateExGst: number;
}

const COMMON_EXCLUDED_PRESETS = [
  "Walls wash / blinds / ceiling",
  "AC / exterior areas",
  "Heavy duty bathroom",
  "Carpet steam cleaning",
  "Garage / balcony wash",
];

const DEFAULT_CLIENT_DISCLAIMER =
  "The client confirmed that they are happy for the listed items to be cleaned with a normal wipe only and understands and accepts the items that are not included in the cleaning. The client also understands that if any item is damaged or deteriorated, it may not be possible to clean or restore it, and accepts that any existing permanent stains cannot be removed.";

export function FinalInvoiceComposerCard({
  jobId,
  customerEmail,
  initialItems,
  totalPaid,
}: {
  jobId: string;
  customerEmail?: string | null;
  initialItems: EditableInvoiceLine[];
  totalPaid: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<EditableInvoiceLine[]>(
    initialItems.length > 0
      ? initialItems
      : [{ description: "Cleaning Service", qty: 1, rateExGst: 0 }]
  );
  const [excludedText, setExcludedText] = useState("");
  const [disclaimer, setDisclaimer] = useState(DEFAULT_CLIENT_DISCLAIMER);
  const [includeDisclaimer, setIncludeDisclaimer] = useState(true);
  const [pickerCategory, setPickerCategory] = useState("");
  const [pickerSubService, setPickerSubService] = useState("");
  const [customName, setCustomName] = useState("");
  const [customQty, setCustomQty] = useState("1");
  const [customRateExGst, setCustomRateExGst] = useState("");
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const activeCategoryGroup = useMemo(
    () =>
      WEBSITE_SERVICE_CATEGORIES.find((c) => c.category === pickerCategory) ||
      null,
    [pickerCategory]
  );

  const isPickerCustom =
    pickerCategory === CUSTOM_CATEGORY_VALUE ||
    pickerSubService === CUSTOM_SUB_VALUE;

  const selectedSiteItem = useMemo(() => {
    if (!activeCategoryGroup || !pickerSubService || isPickerCustom) return null;
    return (
      activeCategoryGroup.items.find((i) => i.name === pickerSubService) || null
    );
  }, [activeCategoryGroup, pickerSubService, isPickerCustom]);

  const handleAddFromPicker = () => {
    const qtyNum = Math.max(1, Math.round(Number(customQty) || 1));
    if (selectedSiteItem) {
      setItems((prev) => [
        ...prev,
        {
          description: selectedSiteItem.name,
          subtitle: pickerCategory,
          qty: qtyNum,
          rateExGst: selectedSiteItem.priceExGst,
        },
      ]);
      setPickerSubService("");
      setCustomQty("1");
      return;
    }
    if (isPickerCustom) {
      const name = customName.trim();
      const rate = Number(customRateExGst);
      if (!name || !Number.isFinite(rate) || rate < 0) return;
      setItems((prev) => [
        ...prev,
        {
          description: name,
          subtitle:
            pickerCategory && pickerCategory !== CUSTOM_CATEGORY_VALUE
              ? pickerCategory
              : "Custom Service",
          qty: qtyNum,
          rateExGst: Number(rate.toFixed(2)),
        },
      ]);
      setCustomName("");
      setCustomRateExGst("");
      setCustomQty("1");
      if (pickerSubService === CUSTOM_SUB_VALUE) setPickerSubService("");
    }
  };

  const subTotalEx = Number(
    items
      .reduce(
        (sum, it) =>
          sum +
          Math.max(1, Number(it.qty) || 1) *
            (Number.isFinite(Number(it.rateExGst)) ? Number(it.rateExGst) : 0),
        0
      )
      .toFixed(2)
  );
  const gstAmt = Number((subTotalEx * 0.1).toFixed(2));
  const totalIncl = Number((subTotalEx + gstAmt).toFixed(2));
  const balanceDue = Math.max(0, Number((totalIncl - totalPaid).toFixed(2)));

  const updateItem = (
    index: number,
    patch: Partial<EditableInvoiceLine>
  ) => {
    setItems((prev) =>
      prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it))
    );
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      { description: "", subtitle: "", qty: 1, rateExGst: 0 },
    ]);
  };

  const removeItem = (index: number) => {
    setItems((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  };

  const toggleExcludedPreset = (preset: string) => {
    const lines = excludedText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.includes(preset)) {
      setExcludedText(lines.filter((l) => l !== preset).join("\n"));
    } else {
      setExcludedText([...lines, preset].join("\n"));
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerEmail) {
      setFeedback({
        type: "err",
        text: "Customer email address is required on the lead to send the Final Tax Invoice.",
      });
      return;
    }
    const cleanedItems = items
      .map((it) => ({
        description: it.description.trim(),
        subtitle: it.subtitle?.trim() || undefined,
        qty: Math.max(1, Number(it.qty) || 1),
        rateExGst: Number((Number(it.rateExGst) || 0).toFixed(2)),
      }))
      .filter((it) => it.description.length > 0);

    if (cleanedItems.length === 0) {
      setFeedback({
        type: "err",
        text: "Please keep at least one service line item.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("jobId", jobId);
      fd.set("itemsJson", JSON.stringify(cleanedItems));
      fd.set("excludedText", excludedText);
      fd.set("clientDisclaimer", includeDisclaimer ? disclaimer.trim() : "");
      const res = await sendCustomFinalJobInvoiceAction(fd);
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: res.error || "Could not send Final Tax Invoice.",
        });
      } else {
        setFeedback({
          type: "ok",
          text:
            res.message ||
            `Final Tax Invoice emailed to ${customerEmail} (A$${totalIncl.toFixed(2)} incl. GST).`,
        });
        router.refresh();
      }
    });
  };

  return (
    <details className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <summary className="px-5 py-4 cursor-pointer select-none flex items-center justify-between gap-2 hover:bg-slate-50">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0a6c7a] shrink-0" />
          <div>
            <div className="text-sm font-bold text-slate-900">
              Edit &amp; Send Final Tax Invoice (Adjust Work Done / Excluded Items)
            </div>
            <div className="text-xs text-slate-500">
              Customize line items, remove work not done, add Excluded items &amp; client confirmation notes before emailing.
            </div>
          </div>
        </div>
        <span className="text-xs font-semibold text-[#0a6c7a] shrink-0">
          Customize →
        </span>
      </summary>

      <form
        onSubmit={handleSend}
        className="p-4 sm:p-5 border-t border-slate-100 space-y-4 text-xs"
      >
        {/* Quick Add from Official Website Service -> Sub-Service (auto-priced) or Other (manual price) */}
        <div className="p-3 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2.5">
          <div className="text-[11px] font-bold text-[#07222b] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#0a6c7a]" />
            Add from Service &amp; Sub-Service (Auto Website Price or Custom)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                1. Service Category
              </label>
              <select
                value={pickerCategory}
                onChange={(e) => {
                  setPickerCategory(e.target.value);
                  setPickerSubService("");
                  setCustomName("");
                  setCustomRateExGst("");
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">— Select Service —</option>
                {WEBSITE_SERVICE_CATEGORIES.map((group) => (
                  <option key={group.category} value={group.category}>
                    {group.category} ({group.items.length})
                  </option>
                ))}
                <option value={CUSTOM_CATEGORY_VALUE}>
                  + Other / Custom Service (Enter Price)
                </option>
              </select>
            </div>

            {activeCategoryGroup && (
              <div className="sm:col-span-5">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  2. Sub-Service (Excl. GST)
                </label>
                <select
                  value={pickerSubService}
                  onChange={(e) => setPickerSubService(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">— Select Sub-Service —</option>
                  {activeCategoryGroup.items.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name} — A${item.priceExGst.toFixed(2)} ex. GST
                    </option>
                  ))}
                  <option value={CUSTOM_SUB_VALUE}>
                    + Other Sub-Service (Enter Price)
                  </option>
                </select>
              </div>
            )}

            {selectedSiteItem && (
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddFromPicker}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add (A${selectedSiteItem.priceExGst.toFixed(0)})
                </button>
              </div>
            )}
          </div>

          {isPickerCustom && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-1">
              <div className="sm:col-span-5">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Custom Service Name *
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Heavy duty rangehood degrease"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Qty
                </label>
                <input
                  type="number"
                  min="1"
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Price Excl. GST ($) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={customRateExGst}
                  onChange={(e) => setCustomRateExGst(e.target.value)}
                  placeholder="e.g. 120.00"
                  className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={
                    !customName.trim() ||
                    customRateExGst === "" ||
                    !Number.isFinite(Number(customRateExGst))
                  }
                  onClick={handleAddFromPicker}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Editable Line Items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="font-bold text-slate-800">
              Service Line Items (Excl. GST)
            </label>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-[#0a6c7a] border border-teal-200 font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Blank Row
            </button>
          </div>

          <div className="space-y-2">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-6 space-y-1">
                  <input
                    type="text"
                    required
                    value={it.description}
                    onChange={(e) =>
                      updateItem(idx, { description: e.target.value })
                    }
                    placeholder="Service item (e.g. Oven deep clean, Wall Spot Cleaning)"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={it.subtitle || ""}
                    onChange={(e) =>
                      updateItem(idx, { subtitle: e.target.value })
                    }
                    placeholder="Optional note (e.g. Custom Price Adjustment)"
                    className="w-full px-2.5 py-1 text-[11px] border border-slate-200 rounded-lg bg-white text-slate-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-slate-500 mb-0.5">
                    Qty
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={it.qty}
                    onChange={(e) =>
                      updateItem(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[10px] text-slate-500 mb-0.5">
                    Rate Ex. GST ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={it.rateExGst}
                    onChange={(e) =>
                      updateItem(idx, { rateExGst: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    disabled={items.length <= 1}
                    title="Remove line item"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Excluded / Work Not Done */}
        <div className="space-y-1.5">
          <label className="block font-bold text-slate-800">
            Excluded / Work Not Done (optional — printed clearly on invoice)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {COMMON_EXCLUDED_PRESETS.map((preset) => {
              const active = excludedText
                .split("\n")
                .map((l) => l.trim())
                .includes(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => toggleExcludedPreset(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                    active
                      ? "bg-amber-100 border-amber-400 text-amber-950"
                      : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {active ? "✓ " : "+ "}
                  {preset}
                </button>
              );
            })}
          </div>
          <textarea
            rows={3}
            value={excludedText}
            onChange={(e) => setExcludedText(e.target.value)}
            placeholder={"One item per line, e.g.:\nWalls wash / blinds / ceiling\nAC / exterior areas\nHeavy duty bathroom"}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>

        {/* Client Acknowledgement Disclaimer */}
        <div className="space-y-1.5">
          <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={includeDisclaimer}
              onChange={(e) => setIncludeDisclaimer(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#0a6c7a]"
            />
            Include Client Confirmation &amp; Condition Disclaimer on Invoice
          </label>
          {includeDisclaimer && (
            <textarea
              rows={3}
              value={disclaimer}
              onChange={(e) => setDisclaimer(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            />
          )}
        </div>

        {/* Live Totals Preview */}
        <div className="rounded-xl bg-[#f3f8f8] border border-[#cde0e3] p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div>
            <div className="text-[10px] text-slate-500">Subtotal (ex. GST)</div>
            <div className="font-bold text-slate-900">A${subTotalEx.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">GST (10%)</div>
            <div className="font-bold text-slate-800">+ A${gstAmt.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Final Total</div>
            <div className="font-extrabold text-[#07222b]">A${totalIncl.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-emerald-700">Total Paid</div>
            <div className="font-bold text-emerald-700">A${totalPaid.toFixed(2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Balance Due</div>
            <div className="font-extrabold text-[#0a6c7a]">A${balanceDue.toFixed(2)}</div>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              feedback.type === "ok"
                ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                : "bg-rose-50 border border-rose-200 text-rose-700"
            }`}
          >
            {feedback.type === "ok" && (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            {feedback.text}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500">
            Emails PDF to:{" "}
            <strong className="text-slate-700">
              {customerEmail || "No email on lead"}
            </strong>
          </span>
          <button
            type="submit"
            disabled={isPending || !customerEmail}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {isPending ? "Sending Final Invoice..." : "Send Final Tax Invoice (PDF)"}
          </button>
        </div>
      </form>
    </details>
  );
}
