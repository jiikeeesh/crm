"use client";

import { useState } from "react";

interface GstAmountInputProps {
  /** Hidden input name submitted to server action (submits the Incl. GST total) */
  name?: string;
  id?: string;
  /** Initial total amount INCLUDING 10% GST stored in DB (optional) */
  defaultInclGst?: number;
  /** Initial amount EXCLUDING GST if creating a new lead with a preset ex-GST price */
  defaultExGst?: number;
  label?: string;
  placeholder?: string;
  required?: boolean;
  compact?: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmt(n: number): string {
  return `A$${n.toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Lets staff enter the Service Price EXCLUDING GST (non-GST amount),
 * displays live Excl. GST / +10% GST / Incl. GST totals, and submits
 * the final Incl. GST total in the hidden `name` input (`quotedAmount`).
 */
export function GstAmountInput({
  name = "quotedAmount",
  id,
  defaultInclGst,
  defaultExGst,
  label = "Quoted Amount — Excl. GST ($)",
  placeholder = "e.g. 350.00",
  required = false,
  compact = false,
}: GstAmountInputProps) {
  const initialEx =
    typeof defaultExGst === "number" && defaultExGst > 0
      ? String(round2(defaultExGst))
      : typeof defaultInclGst === "number" && defaultInclGst > 0
        ? String(round2(defaultInclGst / 1.1))
        : "";

  const [exGstRaw, setExGstRaw] = useState(initialEx);

  const parsedEx = Number(exGstRaw);
  const validEx = Number.isFinite(parsedEx) && parsedEx > 0 ? round2(parsedEx) : 0;
  const gstAmount = round2(validEx * 0.1);
  const inclGst = round2(validEx + gstAmount);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-slate-600 mb-1"
      >
        {label}
      </label>
      <input
        id={id}
        type="number"
        step="0.01"
        min="0"
        required={required}
        value={exGstRaw}
        onChange={(e) => setExGstRaw(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
      />
      <input type="hidden" name={name} value={validEx > 0 ? inclGst.toFixed(2) : "0"} />

      <div
        className={`mt-1.5 rounded-lg bg-[#f3f8f8] border border-[#cde0e3] ${
          compact ? "px-2.5 py-1.5" : "px-3 py-2"
        } grid grid-cols-3 gap-1.5 text-[11px]`}
      >
        <div>
          <div className="text-[10px] text-slate-500 font-medium">Excl. GST</div>
          <div className="font-bold text-slate-800">{fmt(validEx)}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500 font-medium">GST (10%)</div>
          <div className="font-bold text-slate-700">+ {fmt(gstAmount)}</div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-[#0a6c7a] font-semibold">Incl. GST</div>
          <div className="font-extrabold text-[#07222b]">{fmt(inclGst)}</div>
        </div>
      </div>
    </div>
  );
}
