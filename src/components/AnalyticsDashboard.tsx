"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Filter } from "lucide-react";

export type AnalyticsStatus =
  | "COMPLETED"
  | "IN_PROGRESS"
  | "PENDING"
  | "OVERDUE";

export interface AnalyticsItem {
  id: string;
  title: string;
  href: string;
  department: "Cleaning Operations" | "Sales & Leads" | "Websites & SEO";
  category: string;
  assigneeName: string;
  status: AnalyticsStatus;
  createdAt: string; // ISO
  completedAt: string | null; // ISO
  dueDate: string | null; // YYYY-MM-DD or ISO
  finishedOnTime: boolean | null;
  lateDays: number;
}

interface StackedGroupRow {
  label: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  overdue: number;
  pctDone: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatShortDate(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${d}/${m}`;
}

function formatDisplayDate(raw: string | null): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function buildStackedRows(
  items: AnalyticsItem[],
  keyFn: (item: AnalyticsItem) => string
): StackedGroupRow[] {
  const map = new Map<string, StackedGroupRow>();
  for (const item of items) {
    const label = keyFn(item) || "Unassigned";
    const row = map.get(label) || {
      label,
      total: 0,
      completed: 0,
      inProgress: 0,
      pending: 0,
      overdue: 0,
      pctDone: 0,
    };
    row.total += 1;
    if (item.status === "COMPLETED") row.completed += 1;
    else if (item.status === "IN_PROGRESS") row.inProgress += 1;
    else if (item.status === "OVERDUE") row.overdue += 1;
    else row.pending += 1;
    map.set(label, row);
  }
  return Array.from(map.values())
    .map((r) => ({
      ...r,
      pctDone: r.total > 0 ? Math.round((r.completed / r.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || b.pctDone - a.pctDone);
}

function LegendDots() {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-slate-500 pt-2">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-[#0a6c7a]" />
        Completed
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-emerald-400" />
        In progress
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-[#f5b841]" />
        Pending
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-rose-500" />
        Overdue
      </span>
    </div>
  );
}

function StackedProgressBar({ row }: { row: StackedGroupRow }) {
  const safeTotal = Math.max(row.total, 1);
  const completedPct = (row.completed / safeTotal) * 100;
  const inProgressPct = (row.inProgress / safeTotal) * 100;
  const pendingPct = (row.pending / safeTotal) * 100;
  const overduePct = (row.overdue / safeTotal) * 100;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-800 truncate">
          {row.label}
        </span>
        <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
          {row.total} {row.total === 1 ? "item" : "items"} &bull; {row.pctDone}%
          done
        </span>
      </div>
      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
        {completedPct > 0 && (
          <div
            style={{ width: `${completedPct}%` }}
            className="h-full bg-[#0a6c7a]"
            title={`Completed: ${row.completed}`}
          />
        )}
        {inProgressPct > 0 && (
          <div
            style={{ width: `${inProgressPct}%` }}
            className="h-full bg-emerald-400"
            title={`In progress: ${row.inProgress}`}
          />
        )}
        {pendingPct > 0 && (
          <div
            style={{ width: `${pendingPct}%` }}
            className="h-full bg-[#f5b841]"
            title={`Pending: ${row.pending}`}
          />
        )}
        {overduePct > 0 && (
          <div
            style={{ width: `${overduePct}%` }}
            className="h-full bg-rose-500"
            title={`Overdue: ${row.overdue}`}
          />
        )}
      </div>
    </div>
  );
}

export function AnalyticsDashboard({
  items,
  generatedAtIso,
}: {
  items: AnalyticsItem[];
  generatedAtIso: string;
}) {
  const [department, setDepartment] = useState<string>("ALL");
  const [rangeDays, setRangeDays] = useState<number>(30);

  const nowMs = useMemo(() => {
    const parsed = new Date(generatedAtIso).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  }, [generatedAtIso]);

  const filtered = useMemo(() => {
    const cutoffMs =
      rangeDays > 0 ? nowMs - rangeDays * 24 * 60 * 60 * 1000 : 0;

    return items.filter((item) => {
      if (department !== "ALL" && item.department !== department) return false;
      if (cutoffMs > 0) {
        const createdMs = new Date(item.createdAt).getTime();
        const completedMs = item.completedAt
          ? new Date(item.completedAt).getTime()
          : 0;
        const isInWindow =
          (!Number.isNaN(createdMs) && createdMs >= cutoffMs) ||
          (!Number.isNaN(completedMs) && completedMs >= cutoffMs) ||
          item.status === "OVERDUE";
        if (!isInWindow) return false;
      }
      return true;
    });
  }, [items, department, rangeDays, nowMs]);

  // 1. Top 4 KPIs
  const completedItems = useMemo(
    () => filtered.filter((i) => i.status === "COMPLETED"),
    [filtered]
  );
  const openItems = useMemo(
    () => filtered.filter((i) => i.status !== "COMPLETED"),
    [filtered]
  );
  const overdueItems = useMemo(
    () =>
      filtered
        .filter((i) => i.status === "OVERDUE")
        .sort((a, b) => b.lateDays - a.lateDays),
    [filtered]
  );

  const onTimeEligible = completedItems.filter(
    (i) => i.finishedOnTime !== null
  );
  const onTimeCount = onTimeEligible.filter((i) => i.finishedOnTime).length;
  const onTimeRate =
    onTimeEligible.length > 0
      ? (onTimeCount / onTimeEligible.length) * 100
      : completedItems.length > 0
        ? 100
        : 0;

  const effectiveDays = rangeDays > 0 ? rangeDays : 30;
  const avgOutputPerDay = completedItems.length / effectiveDays;

  const avgCompletionDays = useMemo(() => {
    const durations: number[] = [];
    for (const item of completedItems) {
      if (!item.completedAt) continue;
      const start = new Date(item.createdAt).getTime();
      const end = new Date(item.completedAt).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
        durations.push((end - start) / (1000 * 60 * 60 * 24));
      }
    }
    if (durations.length === 0) return 0;
    return durations.reduce((a, b) => a + b, 0) / durations.length;
  }, [completedItems]);

  const overduePctOfOpen =
    openItems.length > 0
      ? Math.round((overdueItems.length / openItems.length) * 100)
      : 0;

  // 2. Weekly Created & Completed Trend (5 weekly buckets)
  const weeklyTrend = useMemo(() => {
    const bucketCount = rangeDays === 7 ? 7 : 5;
    const stepDays =
      rangeDays === 7 ? 1 : rangeDays === 90 ? 18 : 7;
    const buckets: {
      label: string;
      startMs: number;
      endMs: number;
      created: number;
      completed: number;
    }[] = [];

    for (let i = bucketCount - 1; i >= 0; i--) {
      const endMs = nowMs - i * stepDays * 24 * 60 * 60 * 1000;
      const startMs = endMs - stepDays * 24 * 60 * 60 * 1000;
      buckets.push({
        label: formatShortDate(new Date(startMs)),
        startMs,
        endMs,
        created: 0,
        completed: 0,
      });
    }

    for (const item of filtered) {
      const cMs = new Date(item.createdAt).getTime();
      if (!Number.isNaN(cMs)) {
        for (const b of buckets) {
          if (cMs >= b.startMs && cMs <= b.endMs) {
            b.created += 1;
            break;
          }
        }
      }
      if (item.completedAt) {
        const doneMs = new Date(item.completedAt).getTime();
        if (!Number.isNaN(doneMs)) {
          for (const b of buckets) {
            if (doneMs >= b.startMs && doneMs <= b.endMs) {
              b.completed += 1;
              break;
            }
          }
        }
      }
    }

    const maxVal = Math.max(
      1,
      ...buckets.flatMap((b) => [b.created, b.completed])
    );
    const totalCreated = buckets.reduce((s, b) => s + b.created, 0);
    const totalCompleted = buckets.reduce((s, b) => s + b.completed, 0);

    return { buckets, maxVal, totalCreated, totalCompleted };
  }, [filtered, rangeDays, nowMs]);

  // 3. Breakdown rows
  const byDepartment = useMemo(
    () => buildStackedRows(filtered, (i) => i.department),
    [filtered]
  );
  const byMember = useMemo(
    () => buildStackedRows(filtered, (i) => i.assigneeName).slice(0, 8),
    [filtered]
  );
  const byCategory = useMemo(
    () => buildStackedRows(filtered, (i) => i.category).slice(0, 8),
    [filtered]
  );

  return (
    <div className="space-y-5">
      {/* Header + Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            In-depth analytics
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Performance, completion rates and overall progress across Cleaning
            Jobs, Sales &amp; Leads, and Websites &amp; SEO.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="ALL">All departments</option>
              <option value="Cleaning Operations">Cleaning Operations</option>
              <option value="Sales & Leads">Sales &amp; Leads</option>
              <option value="Websites & SEO">Websites &amp; SEO</option>
            </select>
          </div>

          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={rangeDays}
              onChange={(e) => setRangeDays(Number(e.target.value))}
              className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={0}>All time</option>
            </select>
          </div>
        </div>
      </div>

      {/* Row 1: 4 KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            On-time completion rate
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tracking-tight">
            {onTimeRate.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {onTimeEligible.length > 0
              ? `${onTimeCount}/${onTimeEligible.length} items finished on time`
              : `${completedItems.length} completed item(s)`}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Average output / day
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tracking-tight">
            {avgOutputPerDay.toFixed(1)}{" "}
            <span className="text-xl font-bold text-slate-700">tasks</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {completedItems.length} completed in {effectiveDays} days
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Average completion time
          </div>
          <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tracking-tight">
            {avgCompletionDays.toFixed(1)}{" "}
            <span className="text-xl font-bold text-slate-700">days</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Based on {completedItems.length} completed{" "}
            {completedItems.length === 1 ? "item" : "items"}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Overdue tasks
          </div>
          <div
            className={`text-3xl font-extrabold mt-1.5 tracking-tight ${
              overdueItems.length > 0 ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {overdueItems.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {overduePctOfOpen}% of open items
          </div>
        </div>
      </div>

      {/* Row 2: Created & Completed Trend + Progress by Department */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Created & completed trend */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Created &amp; completed trend
            </h2>
            <span className="text-xs text-slate-500">
              {rangeDays === 7 ? "By day" : "By period"} &bull;{" "}
              {weeklyTrend.totalCreated} created, {weeklyTrend.totalCompleted}{" "}
              completed
            </span>
          </div>

          <div className="h-48 flex items-end justify-around gap-3 pt-6 pb-2 border-b border-slate-100">
            {weeklyTrend.buckets.map((bucket) => {
              const createdH = Math.max(
                bucket.created > 0 ? 12 : 4,
                Math.round((bucket.created / weeklyTrend.maxVal) * 130)
              );
              const completedH = Math.max(
                bucket.completed > 0 ? 12 : 4,
                Math.round((bucket.completed / weeklyTrend.maxVal) * 130)
              );
              return (
                <div
                  key={bucket.label}
                  className="flex flex-col items-center gap-2 flex-1"
                >
                  <div className="flex items-end gap-1.5 h-36">
                    <div className="flex flex-col items-center justify-end gap-1">
                      <span className="text-[11px] font-bold text-blue-600">
                        {bucket.created}
                      </span>
                      <div
                        style={{ height: `${createdH}px` }}
                        className="w-5 sm:w-6 rounded-t-md bg-blue-500 transition-all"
                        title={`Created: ${bucket.created}`}
                      />
                    </div>
                    <div className="flex flex-col items-center justify-end gap-1">
                      <span className="text-[11px] font-bold text-[#0a6c7a]">
                        {bucket.completed}
                      </span>
                      <div
                        style={{ height: `${completedH}px` }}
                        className="w-5 sm:w-6 rounded-t-md bg-[#0a6c7a] transition-all"
                        title={`Completed: ${bucket.completed}`}
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-4 pt-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              Created
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0a6c7a]" />
              Completed
            </span>
          </div>
        </div>

        {/* Progress by department */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Progress by department
            </h2>
            {byDepartment.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No records in this date range.
              </div>
            ) : (
              <div className="space-y-3.5">
                {byDepartment.map((row) => (
                  <StackedProgressBar key={row.label} row={row} />
                ))}
              </div>
            )}
          </div>
          <LegendDots />
        </div>
      </div>

      {/* Row 3: Workload by Member + Workload by Category + Top Overdue Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Workload by member */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Workload by member
            </h2>
            {byMember.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No team workload data yet.
              </div>
            ) : (
              <div className="space-y-3">
                {byMember.map((row) => (
                  <StackedProgressBar key={row.label} row={row} />
                ))}
              </div>
            )}
          </div>
          <LegendDots />
        </div>

        {/* Workload by category */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Workload by category
            </h2>
            {byCategory.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No categories found in this range.
              </div>
            ) : (
              <div className="space-y-3">
                {byCategory.map((row) => (
                  <StackedProgressBar key={row.label} row={row} />
                ))}
              </div>
            )}
          </div>
          <LegendDots />
        </div>

        {/* Top overdue tasks */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Top overdue tasks
            </h2>
            <span className="text-xs font-bold text-slate-500">
              {overdueItems.length}
            </span>
          </div>

          {overdueItems.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-emerald-700 font-semibold bg-emerald-50/50 rounded-xl border border-emerald-100">
              All clear — no overdue items!
            </div>
          ) : (
            <div className="space-y-3">
              {overdueItems.slice(0, 6).map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-200 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-[#07222b] text-[#f5b841] text-[11px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(item.assigneeName)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.assigneeName} &bull; Due{" "}
                        {formatDisplayDate(item.dueDate)}
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold whitespace-nowrap shrink-0">
                    Late {Math.max(1, item.lateDays)} day(s)
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
