"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ListChecks,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { WEBSITE_SERVICE_CATEGORIES } from "@/lib/website-price-catalog";
import { updateLeadScopeItemsAction } from "@/actions/leads";
import { sendCustomFinalJobInvoiceAction } from "@/actions/jobs";

export interface EditableScopeItem {
  title: string;
  qty: number;
  rateExGst: number;
}

const CUSTOM_CATEGORY_VALUE = "__OTHER_CUSTOM_SERVICE__";
const CUSTOM_SUB_VALUE = "__OTHER_CUSTOM_SUB__";

export function LeadScopeItemsCard({
  leadId,
  jobId,
  customerEmail,
  initialItems,
  canEdit,
  hasLinkedJob,
}: {
  leadId: string;
  jobId?: string;
  customerEmail?: string | null;
  initialItems: EditableScopeItem[];
  canEdit: boolean;
  hasLinkedJob: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<EditableScopeItem[]>(initialItems);
  const [pickerCategory, setPickerCategory] = useState("");
  const [pickerSub, setPickerSub] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customQty, setCustomQty] = useState("1");
  const [customRate, setCustomRate] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const activeCategoryGroup = useMemo(
    () =>
      WEBSITE_SERVICE_CATEGORIES.find((c) => c.category === pickerCategory) ||
      null,
    [pickerCategory]
  );

  const isCustomPicker =
    pickerCategory === CUSTOM_CATEGORY_VALUE || pickerSub === CUSTOM_SUB_VALUE;

  const selectedSiteItem = useMemo(() => {
    if (!activeCategoryGroup || !pickerSub || isCustomPicker) return null;
    return activeCategoryGroup.items.find((i) => i.name === pickerSub) || null;
  }, [activeCategoryGroup, pickerSub, isCustomPicker]);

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

  const updateRow = (idx: number, patch: Partial<EditableScopeItem>) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
    setFeedback(null);
  };

  const removeRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setFeedback(null);
  };

  const addFromPicker = () => {
    const qtyNum = Math.max(1, Math.round(Number(customQty) || 1));
    if (selectedSiteItem) {
      setItems((prev) => [
        ...prev,
        {
          title: selectedSiteItem.name,
          qty: qtyNum,
          rateExGst: selectedSiteItem.priceExGst,
        },
      ]);
      setPickerSub("");
      setCustomQty("1");
      setFeedback(null);
      return;
    }
    if (isCustomPicker) {
      const title = customTitle.trim();
      const rate = Number(customRate);
      if (!title || !Number.isFinite(rate) || rate < 0) return;
      setItems((prev) => [
        ...prev,
        {
          title,
          qty: qtyNum,
          rateExGst: Number(rate.toFixed(2)),
        },
      ]);
      setCustomTitle("");
      setCustomRate("");
      setCustomQty("1");
      if (pickerSub === CUSTOM_SUB_VALUE) setPickerSub("");
      setFeedback(null);
    }
  };

  const handleSave = () => {
    const cleaned = items
      .map((it) => ({
        title: it.title.trim(),
        qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        rateExGst: Number((Number(it.rateExGst) || 0).toFixed(2)),
      }))
      .filter((it) => it.title.length > 0);

    if (cleaned.length === 0) {
      setFeedback({
        type: "err",
        text: "Keep at least one service or add-on item before saving.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await updateLeadScopeItemsAction({
        leadId,
        items: cleaned,
      });
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: res.error || "Could not update services & pricing.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text:
          res.message ||
          `Saved ${cleaned.length} item(s). Quote total updated to A$${totalIncl.toFixed(2)} incl. GST.`,
      });
      router.refresh();
    });
  };

  const handleSendUpdatedQuote = () => {
    if (!jobId) return;
    if (!customerEmail) {
      setFeedback({
        type: "err",
        text: "Customer email address is required on the lead to send an updated quote.",
      });
      return;
    }
    const cleaned = items
      .map((it) => ({
        title: it.title.trim(),
        qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        rateExGst: Number((Number(it.rateExGst) || 0).toFixed(2)),
      }))
      .filter((it) => it.title.length > 0);

    if (cleaned.length === 0) {
      setFeedback({
        type: "err",
        text: "Keep at least one service or add-on item before sending.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      // 1. Save updated items & price to both Lead & Job
      const saveRes = await updateLeadScopeItemsAction({
        leadId,
        items: cleaned,
      });
      if (!saveRes.ok) {
        setFeedback({
          type: "err",
          text: saveRes.error || "Could not save updated services.",
        });
        return;
      }

      // 2. Email Updated Quote PDF under the SAME invoice number (INV-<jobId>)
      const fd = new FormData();
      fd.set("jobId", jobId);
      fd.set("docTitle", "Updated Quote");
      fd.set(
        "itemsJson",
        JSON.stringify(
          cleaned.map((it) => ({
            description: it.title,
            qty: it.qty,
            rateExGst: it.rateExGst,
          }))
        )
      );
      fd.set("excludedText", "");
      fd.set("clientDisclaimer", "");
      const sendRes = await sendCustomFinalJobInvoiceAction(fd);
      if (!sendRes.ok) {
        setFeedback({
          type: "err",
          text: sendRes.error || "Saved services, but could not email updated quote.",
        });
        return;
      }

      setFeedback({
        type: "ok",
        text:
          sendRes.message ||
          `Updated Quote INV-${jobId} (A$${totalIncl.toFixed(2)} incl. GST) emailed to ${customerEmail}.`,
      });
      router.refresh();
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#0a6c7a]" />
            Services &amp; Add-Ons Breakdown ({items.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All services and website add-ons saved on this lead. Add, subtract,
            or edit Excl. GST prices here — changes stay in the record and flow
            into Quote Emails, PDFs, SMS{hasLinkedJob ? ", and the linked Job" : ""}.
          </p>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-slate-500">Live Total (incl. GST)</div>
          <div className="text-base font-extrabold text-[#0a6c7a]">
            A${totalIncl.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Add Service / Sub-Service Picker */}
      {canEdit && (
        <div className="p-3 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2.5">
          <div className="text-[11px] font-bold text-[#07222b] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#0a6c7a]" />
            Add Service or Add-On (Official Website Prices or Custom)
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
                  setPickerSub("");
                  setCustomTitle("");
                  setCustomRate("");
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
                  + Other / Custom Add-On (Enter Price)
                </option>
              </select>
            </div>

            {activeCategoryGroup && (
              <div className="sm:col-span-5">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  2. Sub-Service / Add-On (Excl. GST)
                </label>
                <select
                  value={pickerSub}
                  onChange={(e) => setPickerSub(e.target.value)}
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
                  onClick={addFromPicker}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add (A${selectedSiteItem.priceExGst.toFixed(0)})
                </button>
              </div>
            )}
          </div>

          {isCustomPicker && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-1">
              <div className="sm:col-span-5">
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Custom Item Name *
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Wall spot clean, Balcony scrub..."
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
                  value={customRate}
                  onChange={(e) => setCustomRate(e.target.value)}
                  placeholder="e.g. 70.00"
                  className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={
                    !customTitle.trim() ||
                    customRate === "" ||
                    !Number.isFinite(Number(customRate))
                  }
                  onClick={addFromPicker}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085a66] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Editable Items List */}
      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="text-xs text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3">
            No itemized services recorded yet. Add services or add-ons above.
          </div>
        ) : (
          items.map((row, idx) => (
            <div
              key={`${idx}-${row.title}`}
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
            >
              <div className="sm:col-span-6">
                <label className="block text-[10px] text-slate-500 mb-0.5 sm:hidden">
                  Service / Add-On
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={row.title}
                  onChange={(e) => updateRow(idx, { title: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 mb-0.5">
                  Qty
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={!canEdit}
                  value={row.qty}
                  onChange={(e) =>
                    updateRow(idx, {
                      qty: Math.max(1, Math.round(Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-500 mb-0.5">
                  Unit Ex. GST ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  disabled={!canEdit}
                  value={row.rateExGst}
                  onChange={(e) =>
                    updateRow(idx, { rateExGst: Number(e.target.value) || 0 })
                  }
                  className="w-full px-2 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    title="Subtract / remove item"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Live GST Summary + Save Button */}
      <div className="rounded-xl bg-[#f3f8f8] border border-[#cde0e3] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            Subtotal (ex. GST): <strong>A${subTotalEx.toFixed(2)}</strong>
          </span>
          <span>
            GST (10%): <strong>+ A${gstAmt.toFixed(2)}</strong>
          </span>
          <span className="text-[#0a6c7a] font-extrabold">
            Total (incl. GST): A${totalIncl.toFixed(2)}
          </span>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPending || items.length === 0}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {isPending ? "Saving..." : "Save Services & Update Price"}
            </button>
            {jobId && (
              <button
                type="button"
                disabled={isPending || items.length === 0 || !customerEmail}
                onClick={handleSendUpdatedQuote}
                title={
                  customerEmail
                    ? `Email updated quote PDF with same number INV-${jobId} to ${customerEmail}`
                    : "No customer email on file"
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#07222b] hover:bg-[#0e3642] disabled:opacity-40 text-[#f5b841] text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isPending
                  ? "Sending..."
                  : `Send Updated Quote (INV-${jobId})`}
              </button>
            )}
          </div>
        )}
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
    </div>
  );
}
