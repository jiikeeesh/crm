"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
  Check,
} from "lucide-react";
import { triggerHaptic } from "@/lib/device-features";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const QUICK_TIMES = [
  { label: "08:00 AM", h24: 8, m: 0 },
  { label: "09:00 AM", h24: 9, m: 0 },
  { label: "10:00 AM", h24: 10, m: 0 },
  { label: "12:00 PM", h24: 12, m: 0 },
  { label: "02:00 PM", h24: 14, m: 0 },
  { label: "04:00 PM", h24: 16, m: 0 },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseValue(
  raw: string,
  mode: "date" | "datetime"
): { year: number; month: number; day: number; hour24: number; minute: number } | null {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();
  const datePart = s.slice(0, 10);
  const mDate = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!mDate) return null;
  const year = Number(mDate[1]);
  const month = Number(mDate[2]) - 1;
  const day = Number(mDate[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  let hour24 = 9;
  let minute = 0;
  if (mode === "datetime") {
    const mTime = s.match(/T(\d{2}):(\d{2})/);
    if (mTime) {
      hour24 = Math.min(23, Math.max(0, Number(mTime[1])));
      minute = Math.min(59, Math.max(0, Number(mTime[2])));
    }
  }
  return { year, month, day, hour24, minute };
}

function formatWireValue(
  year: number,
  month: number,
  day: number,
  hour24: number,
  minute: number,
  mode: "date" | "datetime"
): string {
  const d = `${year}-${pad2(month + 1)}-${pad2(day)}`;
  if (mode === "date") return d;
  return `${d}T${pad2(hour24)}:${pad2(minute)}`;
}

function formatDisplay(raw: string, mode: "date" | "datetime"): string {
  const parsed = parseValue(raw, mode);
  if (!parsed) return "";
  const dt = new Date(
    parsed.year,
    parsed.month,
    parsed.day,
    parsed.hour24,
    parsed.minute
  );
  const dateStr = dt.toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  if (mode === "date") return dateStr;
  const h12 = parsed.hour24 % 12 || 12;
  const ampm = parsed.hour24 >= 12 ? "PM" : "AM";
  return `${dateStr} • ${pad2(h12)}:${pad2(parsed.minute)} ${ampm}`;
}

export interface ModernDatePickerProps {
  name?: string;
  mode?: "date" | "datetime";
  value?: string;
  defaultValue?: string;
  onChange?: (nextValue: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
  allowClear?: boolean;
  /** Useful for Date of Birth pickers where older years are needed */
  minYear?: number;
  maxYear?: number;
}

export function ModernDatePicker({
  name,
  mode = "date",
  value,
  defaultValue = "",
  onChange,
  required = false,
  placeholder,
  className = "",
  allowClear = true,
  minYear = 1940,
  maxYear = 2035,
}: ModernDatePickerProps) {
  const isControlled = value !== undefined;
  const [internalVal, setInternalVal] = useState<string>(defaultValue);
  const currentVal = isControlled ? value : internalVal;

  const [open, setOpen] = useState(false);

  const now = useMemo(() => new Date(), []);
  const initialParsed = parseValue(currentVal, mode);

  const [viewYear, setViewYear] = useState<number>(
    initialParsed?.year ?? now.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(
    initialParsed?.month ?? now.getMonth()
  );
  const [draftYear, setDraftYear] = useState<number>(
    initialParsed?.year ?? now.getFullYear()
  );
  const [draftMonth, setDraftMonth] = useState<number>(
    initialParsed?.month ?? now.getMonth()
  );
  const [draftDay, setDraftDay] = useState<number>(
    initialParsed?.day ?? now.getDate()
  );
  const [draftHour24, setDraftHour24] = useState<number>(
    initialParsed?.hour24 ?? 9
  );
  const [draftMinute, setDraftMinute] = useState<number>(
    initialParsed?.minute ?? 0
  );

  const commitValue = (next: string) => {
    if (!isControlled) setInternalVal(next);
    onChange?.(next);
  };

  const openPicker = () => {
    triggerHaptic("tap");
    const parsed = parseValue(currentVal, mode);
    const ref = new Date();
    const y = parsed?.year ?? ref.getFullYear();
    const m = parsed?.month ?? ref.getMonth();
    const d = parsed?.day ?? ref.getDate();
    const h = parsed?.hour24 ?? 9;
    const min = parsed?.minute ?? 0;
    setViewYear(y);
    setViewMonth(m);
    setDraftYear(y);
    setDraftMonth(m);
    setDraftDay(d);
    setDraftHour24(h);
    setDraftMinute(min);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Build 42-cell calendar grid (6 weeks)
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: {
      year: number;
      month: number;
      day: number;
      inCurrentMonth: boolean;
    }[] = [];

    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ year: py, month: pm, day: d, inCurrentMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        year: viewYear,
        month: viewMonth,
        day: d,
        inCurrentMonth: true,
      });
    }
    let nextDay = 1;
    while (cells.length < 42) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({
        year: ny,
        month: nm,
        day: nextDay++,
        inCurrentMonth: false,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => Math.max(minYear, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => Math.min(maxYear, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const applyPresetOffset = (daysOffset: number) => {
    triggerHaptic("tap");
    const target = new Date();
    target.setDate(target.getDate() + daysOffset);
    const y = target.getFullYear();
    const m = target.getMonth();
    const d = target.getDate();
    setViewYear(y);
    setViewMonth(m);
    setDraftYear(y);
    setDraftMonth(m);
    setDraftDay(d);
    if (mode === "date") {
      commitValue(formatWireValue(y, m, d, draftHour24, draftMinute, "date"));
      setOpen(false);
    }
  };

  const selectDay = (y: number, m: number, d: number) => {
    triggerHaptic("tap");
    setViewYear(y);
    setViewMonth(m);
    setDraftYear(y);
    setDraftMonth(m);
    setDraftDay(d);
    if (mode === "date") {
      commitValue(formatWireValue(y, m, d, draftHour24, draftMinute, "date"));
      setOpen(false);
    }
  };

  const confirmDateTime = () => {
    triggerHaptic("success");
    commitValue(
      formatWireValue(
        draftYear,
        draftMonth,
        draftDay,
        draftHour24,
        draftMinute,
        mode
      )
    );
    setOpen(false);
  };

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic("tap");
    commitValue("");
    setOpen(false);
  };

  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();

  const h12 = draftHour24 % 12 || 12;
  const isPm = draftHour24 >= 12;

  const setHour12 = (newH12: number, pm: boolean) => {
    let h24 = newH12 % 12;
    if (pm) h24 += 12;
    setDraftHour24(h24);
  };

  const displayText = formatDisplay(currentVal, mode);
  const resolvedPlaceholder =
    placeholder ||
    (mode === "datetime" ? "Select date & time..." : "Select date...");

  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = maxYear; y >= minYear; y--) list.push(y);
    return list;
  }, [minYear, maxYear]);

  return (
    <div className="relative w-full">
      {/* Hidden input for native HTML forms & required validation */}
      {name && <input type="hidden" name={name} value={currentVal} />}
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentVal}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}

      {/* Modern Trigger Field */}
      <button
        type="button"
        onClick={openPicker}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm bg-white border border-slate-300 hover:border-[#0a6c7a] focus:outline-none focus:border-[#0a6c7a] focus:ring-2 focus:ring-[#0a6c7a]/20 rounded-xl transition cursor-pointer ${className}`}
      >
        <span
          className={`flex items-center gap-2 min-w-0 truncate ${
            displayText ? "text-slate-900 font-medium" : "text-slate-400"
          }`}
        >
          <CalendarIcon className="w-4 h-4 text-[#0a6c7a] shrink-0" />
          <span className="truncate">
            {displayText || resolvedPlaceholder}
          </span>
        </span>
        {allowClear && currentVal && !required && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date"
            onClick={handleClear}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") handleClear();
            }}
            className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </span>
        )}
      </button>

      {/* Modern Responsive Calendar Sheet (Bottom Sheet on Phone, Elevated Modal on Tablet & Desktop) */}
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[160] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)",
              }}
              className="w-full sm:max-w-[380px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in max-h-[92dvh] flex flex-col"
            >
              {/* Mobile Drag Handle */}
              <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-[#07222b]">
                <div className="w-10 h-1 rounded-full bg-white/25" />
              </div>

              {/* Branded Midnight Teal Header */}
              <div className="bg-[#07222b] text-white px-5 py-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f5b841]">
                    {mode === "datetime" ? "Select Date & Time" : "Select Date"}
                  </div>
                  <div className="text-sm font-bold text-white truncate mt-0.5">
                    {formatDisplay(
                      formatWireValue(
                        draftYear,
                        draftMonth,
                        draftDay,
                        draftHour24,
                        draftMinute,
                        mode
                      ),
                      mode
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close calendar"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-4 space-y-3.5 overflow-y-auto">
                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {[
                    { label: "Today", offset: 0 },
                    { label: "Tomorrow", offset: 1 },
                    { label: "+2 Days", offset: 2 },
                    { label: "Next Week", offset: 7 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => applyPresetOffset(p.offset)}
                      className="px-3 py-1.5 rounded-full bg-[#e9f6f8] hover:bg-[#0a6c7a] text-[#0a6c7a] hover:text-white text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {/* Month & Year Navigation */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={prevMonth}
                    aria-label="Previous month"
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1.5 flex-1 justify-center">
                    <select
                      aria-label="Select month"
                      value={viewMonth}
                      onChange={(e) => setViewMonth(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      {MONTHS.map((mName, idx) => (
                        <option key={mName} value={idx}>
                          {mName}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Select year"
                      value={viewYear}
                      onChange={(e) => setViewYear(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={nextMonth}
                    aria-label="Next month"
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="text-[11px] font-bold text-slate-400 uppercase py-1"
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Day Cells (Large touch-friendly targets for iPhone, Android & iPad) */}
                <div className="grid grid-cols-7 gap-1">
                  {calendarDays.map((cell) => {
                    const isSelected =
                      cell.year === draftYear &&
                      cell.month === draftMonth &&
                      cell.day === draftDay;
                    const isToday =
                      cell.year === todayY &&
                      cell.month === todayM &&
                      cell.day === todayD;

                    return (
                      <button
                        key={`${cell.year}-${cell.month}-${cell.day}`}
                        type="button"
                        onClick={() =>
                          selectDay(cell.year, cell.month, cell.day)
                        }
                        className={`h-10 sm:h-9 rounded-xl text-xs sm:text-[13px] font-semibold flex items-center justify-center transition cursor-pointer ${
                          isSelected
                            ? "bg-[#0a6c7a] text-white shadow-sm ring-2 ring-[#f5b841]/70"
                            : isToday
                              ? "bg-[#e9f6f8] text-[#0a6c7a] ring-1 ring-[#0a6c7a]/40 font-bold"
                              : cell.inCurrentMonth
                                ? "text-slate-800 hover:bg-slate-100"
                                : "text-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>

                {/* Modern Time Picker (for datetime mode) */}
                {mode === "datetime" && (
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      <Clock className="w-3.5 h-3.5 text-[#0a6c7a]" />
                      Time
                    </div>

                    {/* Quick Time Pills */}
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TIMES.map((qt) => {
                        const active =
                          draftHour24 === qt.h24 && draftMinute === qt.m;
                        return (
                          <button
                            key={qt.label}
                            type="button"
                            onClick={() => {
                              triggerHaptic("tap");
                              setDraftHour24(qt.h24);
                              setDraftMinute(qt.m);
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                              active
                                ? "bg-[#0a6c7a] text-white shadow-xs"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {qt.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Fine-Grained Hour / Minute / AM-PM Controls */}
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Hour"
                        value={h12}
                        onChange={(e) =>
                          setHour12(Number(e.target.value), isPm)
                        }
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 cursor-pointer"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(
                          (hr) => (
                            <option key={hr} value={hr}>
                              {pad2(hr)}
                            </option>
                          )
                        )}
                      </select>
                      <span className="font-bold text-slate-400">:</span>
                      <select
                        aria-label="Minute"
                        value={draftMinute}
                        onChange={(e) => setDraftMinute(Number(e.target.value))}
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 cursor-pointer"
                      >
                        {Array.from({ length: 12 }, (_, i) => i * 5).map(
                          (mn) => (
                            <option key={mn} value={mn}>
                              {pad2(mn)}
                            </option>
                          )
                        )}
                      </select>

                      {/* AM / PM Pill Toggle */}
                      <div className="inline-flex rounded-xl bg-slate-100 p-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setHour12(h12, false)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            !isPm
                              ? "bg-[#0a6c7a] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          AM
                        </button>
                        <button
                          type="button"
                          onClick={() => setHour12(h12, true)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            isPm
                              ? "bg-[#0a6c7a] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          PM
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="px-4 pt-2.5 pb-1 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                {allowClear && !required ? (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={confirmDateTime}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-[#f5b841]" />
                  Confirm
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
