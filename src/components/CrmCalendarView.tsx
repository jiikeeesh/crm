"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  CalendarEventItem,
  CalendarEventType,
} from "@/lib/calendar-data";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  LayoutGrid,
  AlertTriangle,
} from "lucide-react";

const TYPE_META: Record<
  CalendarEventType,
  {
    label: string;
    chip: string;
    dot: string;
    badge: string;
  }
> = {
  JOB: {
    label: "Jobs",
    chip: "bg-[#e9f6f8] text-[#07222b] border-[#9ed6e0]",
    dot: "bg-[#0a6c7a]",
    badge: "bg-[#e9f6f8] text-[#07222b] border-[#cde0e3]",
  },
  LEAD: {
    label: "Leads",
    chip: "bg-indigo-50 text-indigo-800 border-indigo-200",
    dot: "bg-indigo-600",
    badge: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  FOLLOW_UP: {
    label: "Follow-Ups",
    chip: "bg-amber-50 text-amber-900 border-amber-200",
    dot: "bg-amber-500",
    badge: "bg-amber-50 text-amber-900 border-amber-200",
  },
  DESIGN: {
    label: "Design Tasks",
    chip: "bg-purple-50 text-purple-900 border-purple-200",
    dot: "bg-purple-600",
    badge: "bg-purple-50 text-purple-900 border-purple-200",
  },
  SUBSCRIPTION: {
    label: "Subscriptions",
    chip: "bg-rose-50 text-rose-900 border-rose-200",
    dot: "bg-rose-600",
    badge: "bg-rose-50 text-rose-900 border-rose-200",
  },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMonthLabel(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString("en-AU", {
    month: "long",
    year: "numeric",
  });
}

function formatDayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function toIso(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

export function CrmCalendarView({
  events,
  todayIso,
  allowedTypes,
  scopeLabel,
}: {
  events: CalendarEventItem[];
  todayIso: string;
  allowedTypes: CalendarEventType[];
  scopeLabel: string;
}) {
  const [initY, initM] = todayIso.split("-").map(Number);
  const [year, setYear] = useState(initY || new Date().getFullYear());
  const [monthIndex, setMonthIndex] = useState((initM || 1) - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [typeFilter, setTypeFilter] = useState<CalendarEventType | "ALL">("ALL");
  const [viewMode, setViewMode] = useState<"month" | "agenda">("month");

  const filteredEvents = useMemo(() => {
    if (typeFilter === "ALL") return events;
    return events.filter((e) => e.type === typeFilter);
  }, [events, typeFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const monthEvents = useMemo(
    () => filteredEvents.filter((e) => e.date.startsWith(monthPrefix)),
    [filteredEvents, monthPrefix]
  );

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];

  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const calendarCells: (string | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push(toIso(year, monthIndex, d));
  }
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  const goPrevMonth = () => {
    if (monthIndex === 0) {
      setYear((y) => y - 1);
      setMonthIndex(11);
    } else {
      setMonthIndex((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (monthIndex === 11) {
      setYear((y) => y + 1);
      setMonthIndex(0);
    } else {
      setMonthIndex((m) => m + 1);
    }
  };

  const goToday = () => {
    const [ty, tm] = todayIso.split("-").map(Number);
    if (ty && tm) {
      setYear(ty);
      setMonthIndex(tm - 1);
    }
    setSelectedDate(todayIso);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Month Switcher + Filters + View Mode */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="p-2 rounded-lg hover:bg-white text-slate-700 cursor-pointer transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-1.5 text-xs font-bold text-[#0a6c7a] hover:bg-white rounded-lg cursor-pointer transition"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="p-2 rounded-lg hover:bg-white text-slate-700 cursor-pointer transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {formatMonthLabel(year, monthIndex)}
            </h2>
            <p className="text-[11px] text-slate-500">
              {scopeLabel} • {monthEvents.length} item
              {monthEvents.length === 1 ? "" : "s"} this month
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type Filter Pills */}
          {allowedTypes.length > 1 && (
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 rounded-full p-1">
              <button
                type="button"
                onClick={() => setTypeFilter("ALL")}
                className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition ${
                  typeFilter === "ALL"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All ({events.length})
              </button>
              {allowedTypes.map((t) => {
                const count = events.filter((e) => e.type === t).length;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition ${
                      typeFilter === t
                        ? "bg-[#0a6c7a] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        typeFilter === t ? "bg-[#f5b841]" : TYPE_META[t].dot
                      }`}
                    />
                    {TYPE_META[t].label} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Month / Agenda Toggle */}
          <div className="inline-flex items-center gap-1 bg-slate-100 rounded-full p-1">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition ${
                viewMode === "month"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition ${
                viewMode === "agenda"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Agenda
            </button>
          </div>
        </div>
      </div>

      {viewMode === "month" ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Month Grid */}
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-center text-[11px] font-bold uppercase text-slate-500">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-2.5">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cellIso, idx) => {
                if (!cellIso) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[76px] sm:min-h-[96px] bg-slate-50/40"
                    />
                  );
                }
                const dayNum = Number(cellIso.slice(8, 10));
                const dayEvs = eventsByDate.get(cellIso) || [];
                const isToday = cellIso === todayIso;
                const isSelected = cellIso === selectedDate;
                return (
                  <button
                    key={cellIso}
                    type="button"
                    onClick={() => setSelectedDate(cellIso)}
                    className={`min-h-[76px] sm:min-h-[96px] p-1.5 sm:p-2 text-left align-top flex flex-col gap-1 transition cursor-pointer ${
                      isSelected
                        ? "bg-[#e9f6f8]/70 ring-2 ring-inset ring-[#0a6c7a]"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-bold ${
                          isToday
                            ? "bg-[#0a6c7a] text-white"
                            : "text-slate-700"
                        }`}
                      >
                        {dayNum}
                      </span>
                      {dayEvs.length > 0 && (
                        <span className="text-[10px] font-bold text-slate-400">
                          {dayEvs.length}
                        </span>
                      )}
                    </div>

                    {/* Desktop Chips */}
                    <div className="hidden sm:flex flex-col gap-1 w-full">
                      {dayEvs.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          title={
                            ev.type === "JOB" && ev.assigneeName
                              ? `${ev.title} • Cleaner: ${ev.assigneeName}`
                              : ev.title
                          }
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold truncate ${
                            ev.isOverdue
                              ? "bg-rose-50 text-rose-800 border-rose-200"
                              : TYPE_META[ev.type].chip
                          }`}
                        >
                          <div className="truncate">
                            {ev.time ? `${ev.time} ` : ""}
                            {ev.title}
                          </div>
                          {ev.type === "JOB" && ev.assigneeName && (
                            <div className="text-[9px] font-bold opacity-80 truncate">
                              Cleaner: {ev.assigneeName}
                            </div>
                          )}
                        </div>
                      ))}
                      {dayEvs.length > 2 && (
                        <div className="text-[10px] font-bold text-[#0a6c7a] pl-1">
                          +{dayEvs.length - 2} more
                        </div>
                      )}
                    </div>

                    {/* Mobile Dots */}
                    <div className="flex sm:hidden flex-wrap gap-1 pt-0.5">
                      {dayEvs.slice(0, 4).map((ev) => (
                        <span
                          key={ev.id}
                          className={`w-2 h-2 rounded-full ${
                            ev.isOverdue ? "bg-rose-500" : TYPE_META[ev.type].dot
                          }`}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Detail Panel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 h-fit">
            <div className="border-b border-slate-100 pb-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#0a6c7a] flex items-center gap-1.5">
                <CalendarIcon className="w-3.5 h-3.5" />
                Selected Day
              </div>
              <div className="text-base font-bold text-slate-900 mt-0.5">
                {formatDayLabel(selectedDate)}
              </div>
              <div className="text-xs text-slate-500">
                {selectedDayEvents.length} scheduled item
                {selectedDayEvents.length === 1 ? "" : "s"}
              </div>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nothing scheduled on this day.
              </div>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto pr-0.5">
                {selectedDayEvents.map((ev) => (
                  <Link
                    key={ev.id}
                    href={ev.href}
                    className={`block p-3.5 rounded-xl border transition hover:shadow-xs ${
                      ev.isOverdue
                        ? "bg-rose-50/50 border-rose-200"
                        : "bg-slate-50/60 border-slate-200 hover:border-[#0a6c7a]/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${TYPE_META[ev.type].badge}`}
                      >
                        {TYPE_META[ev.type].label}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-1.5">
                      {ev.title}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {ev.subtitle}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {ev.time && (
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          <Clock className="w-3 h-3 text-[#0a6c7a]" />
                          {ev.time}
                        </span>
                      )}
                      {ev.assigneeName && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                            ev.type === "JOB"
                              ? ev.assigneeName === "Unassigned"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-teal-100 text-[#07222b]"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {ev.type === "JOB" ? "Cleaner:" : "Assigned:"}{" "}
                          <strong>{ev.assigneeName}</strong>
                        </span>
                      )}
                      {ev.amount !== null && ev.amount !== undefined && (
                        <span className="font-bold text-[#07222b]">
                          A${Number(ev.amount).toFixed(2)}
                          {ev.amountLabel ? ` (${ev.amountLabel})` : ""}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                        {ev.status.replaceAll("_", " ")}
                      </span>
                      {ev.isOverdue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Overdue
                        </span>
                      )}
                      {ev.isUnassigned && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          Needs Cleaner
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Agenda List View */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          {monthEvents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No scheduled items in {formatMonthLabel(year, monthIndex)}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {monthEvents.map((ev) => (
                <Link
                  key={ev.id}
                  href={ev.href}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-mono font-bold text-[#0a6c7a]">
                        {ev.date}
                      </span>
                      {ev.time && (
                        <span className="text-slate-500 font-semibold">
                          • {ev.time}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${TYPE_META[ev.type].badge}`}
                      >
                        {TYPE_META[ev.type].label}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {ev.status.replaceAll("_", " ")}
                      </span>
                      {ev.isOverdue && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                          Overdue
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {ev.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {ev.subtitle}
                      {ev.assigneeName ? ` • ${ev.assigneeName}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {ev.amount !== null && ev.amount !== undefined && (
                      <span className="text-sm font-bold text-slate-900">
                        A${Number(ev.amount).toFixed(2)}
                      </span>
                    )}
                    <ExternalLink className="w-4 h-4 text-slate-400" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
