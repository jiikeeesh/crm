"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  Sparkles,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  formatCurrency,
  formatJobStatus,
  JOB_STATUS_COLORS,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";

export interface JobDirectoryRow {
  id: string;
  leadId: string;
  customerName: string;
  serviceType: string;
  serviceAddress: string;
  scheduledDate: string;
  scheduledTime: string | null;
  status: string;
  paymentStatus: string;
  totalAmount: number;
  cleanerName: string | null;
  offeredCleanerName: string | null;
  offerStatus: string;
}

interface Props {
  jobs: JobDirectoryRow[];
  initialFilter?: "ALL" | "UNASSIGNED";
}

export function JobsDirectoryClient({ jobs, initialFilter = "ALL" }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<
    "ALL" | "UNASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "UNPAID" | "PAID"
  >(initialFilter === "UNASSIGNED" ? "UNASSIGNED" : "ALL");

  const stats = useMemo(() => {
    const unassigned = jobs.filter(
      (j) => !j.cleanerName && j.status !== "JOB_CLOSED"
    ).length;
    const inProgress = jobs.filter(
      (j) =>
        j.status === "CLEANER_ARRIVED" ||
        j.status === "CLEANING_IN_PROGRESS" ||
        j.status === "CLEANER_ASSIGNED" ||
        j.status === "CLEANER_NOTIFIED"
    ).length;
    const unpaid = jobs.filter(
      (j) => j.paymentStatus !== "FULLY_PAID" && j.status !== "JOB_CLOSED"
    ).length;
    const completed = jobs.filter(
      (j) =>
        j.status === "JOB_COMPLETED" ||
        j.status === "FINAL_PAYMENT_CHECKED" ||
        j.status === "JOB_CLOSED"
    ).length;
    return { unassigned, inProgress, unpaid, completed };
  }, [jobs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (filter === "UNASSIGNED" && (j.cleanerName || j.status === "JOB_CLOSED")) {
        return false;
      }
      if (
        filter === "IN_PROGRESS" &&
        !(
          j.status === "CLEANER_ARRIVED" ||
          j.status === "CLEANING_IN_PROGRESS" ||
          j.status === "CLEANER_ASSIGNED" ||
          j.status === "CLEANER_NOTIFIED"
        )
      ) {
        return false;
      }
      if (
        filter === "COMPLETED" &&
        !(
          j.status === "JOB_COMPLETED" ||
          j.status === "FINAL_PAYMENT_CHECKED" ||
          j.status === "JOB_CLOSED"
        )
      ) {
        return false;
      }
      if (
        filter === "UNPAID" &&
        (j.paymentStatus === "FULLY_PAID" || j.status === "JOB_CLOSED")
      ) {
        return false;
      }
      if (filter === "PAID" && j.paymentStatus !== "FULLY_PAID") {
        return false;
      }
      if (!q) return true;
      return (
        j.id.toLowerCase().includes(q) ||
        j.leadId.toLowerCase().includes(q) ||
        j.customerName.toLowerCase().includes(q) ||
        j.serviceType.toLowerCase().includes(q) ||
        j.serviceAddress.toLowerCase().includes(q) ||
        (j.cleanerName || "").toLowerCase().includes(q) ||
        j.scheduledDate.toLowerCase().includes(q)
      );
    });
  }, [jobs, query, filter]);

  return (
    <div className="space-y-4">
      {/* Clickable KPI Control Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilter("ALL")}
          className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs transition cursor-pointer ${
            filter === "ALL"
              ? "ring-2 ring-[#0a6c7a] border-[#0a6c7a]"
              : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>All Jobs</span>
            <Sparkles className="w-4 h-4 text-[#0a6c7a]" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{jobs.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("UNASSIGNED")}
          className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs transition cursor-pointer ${
            filter === "UNASSIGNED"
              ? "ring-2 ring-rose-500 border-rose-500"
              : "border-rose-200 hover:border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
            <span>Needs Cleaner</span>
            <AlertCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-1">
            {stats.unassigned}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("IN_PROGRESS")}
          className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs transition cursor-pointer ${
            filter === "IN_PROGRESS"
              ? "ring-2 ring-sky-500 border-sky-500"
              : "border-sky-200 hover:border-sky-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-sky-700">
            <span>Scheduled / Active</span>
            <UserCheck className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-sky-800 mt-1">
            {stats.inProgress}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("UNPAID")}
          className={`text-left bg-white border rounded-2xl p-3.5 shadow-xs transition cursor-pointer ${
            filter === "UNPAID"
              ? "ring-2 ring-amber-500 border-amber-500"
              : "border-amber-200 hover:border-amber-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
            <span>Balance Pending</span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-800 mt-1">
            {stats.unpaid}
          </div>
        </button>
      </div>

      {/* Search + Quick Filter Pills */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Job ID, Client, Suburb, Service, Cleaner, or Date..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ALL", label: `All (${jobs.length})` },
              { id: "UNASSIGNED", label: `Unassigned (${stats.unassigned})` },
              { id: "IN_PROGRESS", label: `Active (${stats.inProgress})` },
              { id: "COMPLETED", label: `Completed (${stats.completed})` },
              { id: "UNPAID", label: `Unpaid (${stats.unpaid})` },
              { id: "PAID", label: "Fully Paid" },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                filter === pill.id
                  ? "bg-[#0a6c7a] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile / Tablet Card View */}
      <div className="md:hidden space-y-3">
        {filtered.map((job) => (
          <Link
            key={job.id}
            href={`/jobs/${job.id}`}
            className="block bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 active:bg-slate-50"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-[#e9f6f8] px-2 py-0.5 rounded">
                    {job.id}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {job.leadId}
                  </span>
                </div>
                <div className="text-base font-bold text-slate-900 mt-1">
                  {job.customerName}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-slate-900">
                  {formatCurrency(job.totalAmount)}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1 mt-0.5">
                  <Calendar className="w-3 h-3" />
                  {job.scheduledDate}
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-800">{job.serviceType}</div>
              <div className="text-slate-500 flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{job.serviceAddress}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  JOB_STATUS_COLORS[job.status] || ""
                }`}
              >
                {formatJobStatus(job.status)}
              </span>
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                }`}
              >
                {job.paymentStatus.replaceAll("_", " ")}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs flex items-center justify-between">
              {job.cleanerName ? (
                <span className="font-semibold text-slate-800">
                  Cleaner: {job.cleanerName}
                </span>
              ) : job.offerStatus === "PENDING_CLEANER" ? (
                <span className="text-amber-800 font-semibold">
                  Offer sent to {job.offeredCleanerName || "Cleaner"}
                </span>
              ) : (
                <span className="text-rose-700 font-semibold">
                  Unassigned — tap to dispatch
                </span>
              )}
              <span className="text-[#0a6c7a] font-bold">Manage &rarr;</span>
            </div>
          </Link>
        ))}
        {filtered.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-400">
            No jobs match your search or filter.
          </div>
        )}
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Job / Lead</th>
                <th className="px-4 py-3">Client &amp; Address</th>
                <th className="px-4 py-3">Schedule &amp; Service</th>
                <th className="px-4 py-3">Cleaner Dispatch</th>
                <th className="px-4 py-3">Stage &amp; Payment</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/80 transition">
                  <td className="px-4 py-3">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="font-mono text-xs font-bold text-[#0a6c7a] hover:underline block"
                    >
                      {job.id}
                    </Link>
                    <span className="font-mono text-[11px] text-slate-400">
                      {job.leadId}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {job.customerName}
                    </div>
                    <div className="text-xs text-slate-500 max-w-xs truncate">
                      {job.serviceAddress}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs font-semibold text-slate-800">
                      {job.serviceType}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {job.scheduledDate} {job.scheduledTime || ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {job.cleanerName ? (
                      <div className="font-semibold text-slate-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        {job.cleanerName}
                      </div>
                    ) : job.offerStatus === "PENDING_CLEANER" ? (
                      <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                        Offer Sent ({job.offeredCleanerName || "Cleaner"})
                      </span>
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                        Unassigned
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          JOB_STATUS_COLORS[job.status] || ""
                        }`}
                      >
                        {formatJobStatus(job.status)}
                      </span>
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                        }`}
                      >
                        {job.paymentStatus.replaceAll("_", " ")}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">
                    {formatCurrency(job.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold transition"
                    >
                      Control &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-10 text-center text-sm text-slate-400"
                  >
                    No jobs match your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
