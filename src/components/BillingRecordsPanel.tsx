"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Search,
  FileSpreadsheet,
  Calendar,
  QrCode,
  Banknote,
  Wallet,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { verifyCashHandoverSafeAction } from "@/actions/finance";

export interface BillingRecordRow {
  leadId: string;
  jobId: string | null;
  customerName: string;
  serviceType: string;
  status: string;
  firstQuotedPrice: number;
  finalQuotedPrice: number;
  advancePaid: number;
  advanceMethod: string;
  remainingQrOnline: number;
  remainingHandCash: number;
  totalSquareOnline: number;
  totalHandCash: number;
  totalPaid: number;
  balanceDue: number;
  cleanerName: string | null;
  cleanerCommission: number;
  cashHeldByCleaner: number;
  companyGivesCleaner: number;
  cleanerReturnsToCompany: number;
  pendingHandoverPaymentIds: string[];
  handoverVerified: boolean;
  handoverVerifiedLabel: string | null;
  leadDateIso: string;
  leadDateLabel: string;
  advanceDateIso: string | null;
  advanceDateLabel: string | null;
  finalPaymentDateIso: string | null;
  finalPaymentDateLabel: string | null;
  jobDateLabel: string | null;
  activityDateIso: string;
}

type RangeKey = "1d" | "7d" | "30d" | "90d" | "all";

const RANGE_OPTIONS: { key: RangeKey; label: string; days: number | null }[] = [
  { key: "1d", label: "1 Day", days: 1 },
  { key: "7d", label: "7 Days", days: 7 },
  { key: "30d", label: "1 Month (30 Days)", days: 30 },
  { key: "90d", label: "3 Months", days: 90 },
  { key: "all", label: "All Time", days: null },
];

function csvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function filterByRange(
  rows: BillingRecordRow[],
  range: RangeKey,
  nowMs: number
): BillingRecordRow[] {
  const opt = RANGE_OPTIONS.find((r) => r.key === range);
  if (!opt || opt.days === null) return rows;
  const cutoffMs = nowMs - opt.days * 24 * 60 * 60 * 1000;
  return rows.filter((r) => {
    const ts = Date.parse(r.activityDateIso);
    if (Number.isNaN(ts)) return false;
    return ts >= cutoffMs;
  });
}

function formatAud(amount: number): string {
  return `A$${amount.toFixed(2)}`;
}

export function BillingRecordsPanel({
  records,
  generatedAtIso,
  canReconcile = false,
}: {
  records: BillingRecordRow[];
  generatedAtIso: string;
  canReconcile?: boolean;
}) {
  const router = useRouter();
  const [range, setRange] = useState<RangeKey>("30d");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [handoverTarget, setHandoverTarget] = useState<BillingRecordRow | null>(
    null
  );
  const [handoverNote, setHandoverNote] = useState("");
  const [verifyingHandover, setVerifyingHandover] = useState(false);
  const [handoverError, setHandoverError] = useState<string | null>(null);
  const [downloadMode, setDownloadMode] = useState<"preset" | "custom">(
    "preset"
  );
  const [downloadPreset, setDownloadPreset] = useState<RangeKey>("30d");
  const [customFromDate, setCustomFromDate] = useState<string>(
    generatedAtIso.slice(0, 10)
  );
  const [customToDate, setCustomToDate] = useState<string>(
    generatedAtIso.slice(0, 10)
  );
  const PAGE_SIZE = 20;

  const nowMs = useMemo(() => {
    const parsed = Date.parse(generatedAtIso);
    return Number.isNaN(parsed) ? 0 : parsed;
  }, [generatedAtIso]);

  const rangedRecords = useMemo(
    () => filterByRange(records, range, nowMs),
    [records, range, nowMs]
  );

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rangedRecords;
    return rangedRecords.filter(
      (r) =>
        r.leadId.toLowerCase().includes(q) ||
        (r.jobId || "").toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.serviceType.toLowerCase().includes(q)
    );
  }, [rangedRecords, query]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filteredRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.firstQuoted += r.firstQuotedPrice;
        acc.finalQuoted += r.finalQuotedPrice;
        acc.advance += r.advancePaid;
        acc.remQr += r.remainingQrOnline;
        acc.remCash += r.remainingHandCash;
        acc.totalSquare += r.totalSquareOnline;
        acc.totalCash += r.totalHandCash;
        acc.cashVerified += r.handoverVerified
          ? r.totalHandCash
          : r.pendingHandoverPaymentIds.length === 0
            ? r.totalHandCash
            : 0;
        acc.cashPending +=
          r.pendingHandoverPaymentIds.length > 0 ? r.cashHeldByCleaner : 0;
        acc.paid += r.totalPaid;
        acc.balance += r.balanceDue;
        acc.cleanerComm += r.cleanerCommission;
        acc.giveCleaner += r.companyGivesCleaner;
        acc.cleanerReturns += r.cleanerReturnsToCompany;
        return acc;
      },
      {
        firstQuoted: 0,
        finalQuoted: 0,
        advance: 0,
        remQr: 0,
        remCash: 0,
        totalSquare: 0,
        totalCash: 0,
        cashVerified: 0,
        cashPending: 0,
        paid: 0,
        balance: 0,
        cleanerComm: 0,
        giveCleaner: 0,
        cleanerReturns: 0,
      }
    );
  }, [filteredRecords]);

  const exportPreviewRows = useMemo(() => {
    if (downloadMode === "preset") {
      return filterByRange(records, downloadPreset, nowMs);
    }
    const fromMs = customFromDate
      ? Date.parse(`${customFromDate}T00:00:00`)
      : Number.NEGATIVE_INFINITY;
    const toMs = customToDate
      ? Date.parse(`${customToDate}T23:59:59.999`)
      : Number.POSITIVE_INFINITY;
    return records.filter((r) => {
      const ts = Date.parse(r.activityDateIso);
      if (Number.isNaN(ts)) return false;
      return ts >= fromMs && ts <= toMs;
    });
  }, [records, downloadMode, downloadPreset, customFromDate, customToDate, nowMs]);

  const exportPreviewCollected = useMemo(
    () => exportPreviewRows.reduce((sum, r) => sum + r.totalPaid, 0),
    [exportPreviewRows]
  );

  const handleDownloadCsv = () => {
    const exportRows = exportPreviewRows;
    const headers = [
      "Lead Serial No",
      "Job Serial No",
      "Customer Name",
      "Service",
      "Status",
      "First Quoted Price (AUD)",
      "Final Quoted Price (AUD)",
      "Advance Paid (AUD)",
      "Advance Method",
      "Remaining Paid - QR / Online (AUD)",
      "Remaining Paid - Hand Cash (AUD)",
      "Total in Square (AUD)",
      "Total Hand Cash (AUD)",
      "Total Paid (AUD)",
      "Balance Due (AUD)",
      "Cleaner Name",
      "Cleaner Commission (AUD)",
      "Hand Cash Held by Cleaner (AUD)",
      "Company to Give Cleaner (AUD)",
      "Cleaner to Return to Company (AUD)",
      "Cleaner Hand Cash Status",
      "Lead Created Date",
      "Advance Paid Date",
      "Final Payment Date",
      "Job Scheduled Date",
    ];

    const lines = [
      headers.map(csvCell).join(","),
      ...exportRows.map((r) =>
        [
          r.leadId,
          r.jobId || "-",
          r.customerName,
          r.serviceType,
          r.status,
          r.firstQuotedPrice.toFixed(2),
          r.finalQuotedPrice.toFixed(2),
          r.advancePaid.toFixed(2),
          r.advanceMethod,
          r.remainingQrOnline.toFixed(2),
          r.remainingHandCash.toFixed(2),
          r.totalSquareOnline.toFixed(2),
          r.totalHandCash.toFixed(2),
          r.totalPaid.toFixed(2),
          r.balanceDue.toFixed(2),
          r.cleanerName || "-",
          r.cleanerCommission.toFixed(2),
          r.cashHeldByCleaner.toFixed(2),
          r.companyGivesCleaner.toFixed(2),
          r.cleanerReturnsToCompany.toFixed(2),
          r.cashHeldByCleaner <= 0
            ? "N/A (Online)"
            : r.handoverVerified
              ? `Received (${r.handoverVerifiedLabel || "Verified"})`
              : "Pending from Cleaner",
          r.leadDateLabel,
          r.advanceDateLabel || "-",
          r.finalPaymentDateLabel || "-",
          r.jobDateLabel || "-",
        ]
          .map(csvCell)
          .join(",")
      ),
      "",
      ["ACCOUNTING SUMMARY", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""].map(csvCell).join(","),
      [
        "Total Money in Square (Online / QR)",
        exportRows.reduce((s, r) => s + r.totalSquareOnline, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Total Hand Cash (All)",
        exportRows.reduce((s, r) => s + r.totalHandCash, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Total Collected (Square + Hand Cash)",
        exportRows.reduce((s, r) => s + r.totalPaid, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Total Cleaner Commissions",
        exportRows.reduce((s, r) => s + r.cleanerCommission, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Company to Give Cleaners (Online)",
        exportRows.reduce((s, r) => s + r.companyGivesCleaner, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Cleaners to Return to Company (Hand Cash)",
        exportRows.reduce((s, r) => s + r.cleanerReturnsToCompany, 0).toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
      [
        "Net Company Revenue (Collected - Cleaner Comm.)",
        exportRows
          .reduce((s, r) => s + (r.totalPaid - r.cleanerCommission), 0)
          .toFixed(2),
        "AUD",
      ]
        .map(csvCell)
        .join(","),
    ];

    // UTF-8 BOM so Microsoft Excel opens currency & symbols cleanly
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = generatedAtIso.slice(0, 10);
    const suffix =
      downloadMode === "custom"
        ? `${customFromDate || "start"}-to-${customToDate || "end"}`
        : `${downloadPreset}-${dateStamp}`;
    a.href = url;
    a.download = `squeaky-payment-records-${suffix}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloadOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Range Filter + Quick Download Export Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="p-2 rounded-xl bg-[#e9f6f8] text-[#0a6c7a] shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Lead &amp; Job Payment Records
              </h2>
              <p className="text-xs text-slate-500">
                Complete ledger of every Lead &amp; Job serial number, first vs.
                final quoted price, advance deposit, remaining QR/Online vs.
                Hand Cash payments, and exact dates.
              </p>
            </div>
          </div>

          {/* Single Clean Download Button (opens Time Frame & Custom Date selector popup) */}
          <button
            type="button"
            onClick={() => {
              setDownloadPreset(range);
              setDownloadOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer shrink-0 self-start lg:self-center"
          >
            <Download className="w-4 h-4 text-[#f5b841]" />
            Download
          </button>
        </div>

        {/* Filter Period Pills + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="max-w-full overflow-x-auto no-scrollbar">
            <div className="inline-flex flex-nowrap items-center gap-1 bg-slate-100 rounded-full p-1">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setRange(opt.key);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    range === opt.key
                      ? "bg-[#07222b] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search Lead ID, Job ID, client..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>
        </div>
      </div>

      {/* Square vs. Hand Cash Account Balance Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-[#07222b] text-white rounded-2xl p-4 shadow-xs border border-[#123d4a]">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#9ed6e0] flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-[#f5b841]" />
            Money in Square (Online / QR)
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 font-mono">
            {formatAud(totals.totalSquare)}{" "}
            <span className="text-xs font-sans text-[#f5b841]">AUD</span>
          </div>
          <div className="text-[11px] text-[#9ed6e0]/80 mt-0.5">
            Includes all online advances + QR/card final balances
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800 flex items-center gap-1.5">
            <Banknote className="w-3.5 h-3.5 text-amber-700" />
            Money in Hand Cash
          </div>
          <div className="text-2xl font-extrabold text-amber-900 mt-1 font-mono">
            {formatAud(totals.totalCash)}{" "}
            <span className="text-xs font-sans text-amber-700">AUD</span>
          </div>
          <div className="text-[11px] text-amber-800/80 mt-0.5">
            Verified: <strong>{formatAud(totals.cashVerified)}</strong> &bull;
            Pending w/ Cleaners: <strong>{formatAud(totals.cashPending)}</strong>
          </div>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-emerald-700" />
            Net Company Account (After Cleaner Comm.)
          </div>
          <div className="text-2xl font-extrabold text-emerald-800 mt-1 font-mono">
            {formatAud(totals.paid - totals.cleanerComm)}{" "}
            <span className="text-xs font-sans text-emerald-700">AUD</span>
          </div>
          <div className="text-[11px] text-emerald-800/80 mt-0.5">
            Total Collected {formatAud(totals.paid)} &minus; Cleaner Comm.{" "}
            {formatAud(totals.cleanerComm)}
          </div>
        </div>
      </div>

      {/* Period Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-slate-500">
            Final Quoted ({filteredRecords.length})
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatAud(totals.finalQuoted)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            First quoted: {formatAud(totals.firstQuoted)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1">
            <Wallet className="w-3.5 h-3.5 text-[#0a6c7a]" />
            Advance Paid
          </div>
          <div className="text-xl font-bold text-[#0a6c7a] mt-1">
            {formatAud(totals.advance)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Deposits collected
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1">
            <QrCode className="w-3.5 h-3.5 text-indigo-600" />
            Remaining (QR / Online)
          </div>
          <div className="text-xl font-bold text-indigo-700 mt-1">
            {formatAud(totals.remQr)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Square / Card / Bank
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1">
            <Banknote className="w-3.5 h-3.5 text-amber-600" />
            Remaining (Hand Cash)
          </div>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatAud(totals.remCash)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Cash to Cleaner / Co.
          </div>
        </div>

        <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-emerald-700">
            Total Collected
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {formatAud(totals.paid)}
          </div>
          <div className="text-[11px] text-rose-600 font-medium mt-0.5">
            Due: {formatAud(totals.balance)}
          </div>
        </div>

        <div className="bg-white border border-[#cde0e3] rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold uppercase text-[#0a6c7a]">
            Cleaner Settlement
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatAud(totals.cleanerComm)}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 space-x-1.5">
            <span className="text-[#0a6c7a] font-semibold">
              Give: {formatAud(totals.giveCleaner)}
            </span>
            <span>&bull;</span>
            <span className="text-amber-700 font-semibold">
              Return: {formatAud(totals.cleanerReturns)}
            </span>
          </div>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-3.5 py-3">Lead / Job Serial</th>
                <th className="px-3.5 py-3">Client &amp; Service</th>
                <th className="px-3.5 py-3 text-right">1st Quote</th>
                <th className="px-3.5 py-3 text-right">Final Quote</th>
                <th className="px-3.5 py-3 text-right">Advance</th>
                <th className="px-3.5 py-3 text-right">Rem. QR / Online</th>
                <th className="px-3.5 py-3 text-right">Rem. Hand Cash</th>
                <th className="px-3.5 py-3 text-right">Balance</th>
                <th className="px-3.5 py-3">Cleaner Comm. &amp; Settlement</th>
                <th className="px-3.5 py-3">Dates Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-sm text-slate-400"
                  >
                    No payment records found for this time period.
                  </td>
                </tr>
              ) : (
                paginated.map((r) => {
                  const quoteChanged =
                    Math.abs(r.finalQuotedPrice - r.firstQuotedPrice) >= 0.01;
                  return (
                    <tr
                      key={`${r.leadId}-${r.jobId || "lead"}`}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="px-3.5 py-3 align-top whitespace-nowrap">
                        <Link
                          href={`/leads/${r.leadId}`}
                          className="font-mono font-bold text-[#0a6c7a] hover:underline block"
                        >
                          {r.leadId}
                        </Link>
                        {r.jobId ? (
                          <Link
                            href={`/jobs/${r.jobId}`}
                            className="font-mono text-[11px] font-semibold text-emerald-700 hover:underline block mt-0.5"
                          >
                            {r.jobId}
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            No Job Yet
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 align-top">
                        <div className="font-semibold text-slate-900">
                          {r.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.serviceType}
                        </div>
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono text-slate-600 whitespace-nowrap">
                        {formatAud(r.firstQuotedPrice)}
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono whitespace-nowrap">
                        <span className="font-bold text-slate-900">
                          {formatAud(r.finalQuotedPrice)}
                        </span>
                        {quoteChanged && (
                          <span className="block text-[10px] font-sans text-amber-700">
                            Updated
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono whitespace-nowrap">
                        <span
                          className={
                            r.advancePaid > 0
                              ? "font-bold text-[#0a6c7a]"
                              : "text-slate-400"
                          }
                        >
                          {formatAud(r.advancePaid)}
                        </span>
                        {r.advancePaid > 0 && (
                          <span className="block text-[10px] font-sans text-slate-500">
                            {r.advanceMethod}
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono whitespace-nowrap">
                        <span
                          className={
                            r.remainingQrOnline > 0
                              ? "font-bold text-indigo-700"
                              : "text-slate-400"
                          }
                        >
                          {formatAud(r.remainingQrOnline)}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono whitespace-nowrap">
                        <span
                          className={
                            r.remainingHandCash > 0
                              ? "font-bold text-amber-700"
                              : "text-slate-400"
                          }
                        >
                          {formatAud(r.remainingHandCash)}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 align-top text-right font-mono whitespace-nowrap">
                        {r.balanceDue <= 0.01 && r.finalQuotedPrice > 0 ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-sans text-[10px] font-bold">
                            Paid
                          </span>
                        ) : (
                          <span className="font-bold text-rose-600">
                            {formatAud(r.balanceDue)}
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 align-top whitespace-nowrap">
                        {r.cleanerCommission > 0 || r.cleanerName ? (
                          <div className="space-y-1">
                            <div className="font-semibold text-slate-900">
                              {r.cleanerName || "Cleaner"}{" "}
                              <span className="font-mono text-[#0a6c7a]">
                                ({formatAud(r.cleanerCommission)})
                              </span>
                            </div>
                            {r.companyGivesCleaner > 0 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-[#e9f6f8] text-[#0a6c7a] border border-[#cde0e3] text-[10px] font-bold">
                                Give Cleaner: {formatAud(r.companyGivesCleaner)}
                                {r.cashHeldByCleaner > 0
                                  ? ` (Kept ${formatAud(r.cashHeldByCleaner)} cash)`
                                  : " (Online)"}
                              </span>
                            ) : r.cleanerReturnsToCompany > 0 ? (
                              <div className="space-y-1">
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                  Keeps {formatAud(r.cleanerCommission)} &bull;
                                  Return Co:{" "}
                                  {formatAud(r.cleanerReturnsToCompany)}
                                </span>
                                {r.handoverVerified ? (
                                  <div
                                    title={
                                      r.handoverVerifiedLabel
                                        ? `Verified on ${r.handoverVerifiedLabel}`
                                        : "Verified"
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    Received from Cleaner
                                  </div>
                                ) : r.pendingHandoverPaymentIds.length > 0 &&
                                  canReconcile ? (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHandoverTarget(r);
                                        setHandoverNote("");
                                        setHandoverError(null);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      Confirm Received{" "}
                                      {formatAud(r.cleanerReturnsToCompany)}
                                    </button>
                                  </div>
                                ) : r.pendingHandoverPaymentIds.length > 0 ? (
                                  <div className="text-[10px] font-semibold text-rose-600">
                                    Awaiting cleaner handover
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  Settled (Kept {formatAud(r.cleanerCommission)})
                                </span>
                                {r.pendingHandoverPaymentIds.length > 0 &&
                                  canReconcile && (
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setHandoverTarget(r);
                                          setHandoverNote("");
                                          setHandoverError(null);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        Verify Cash Handover
                                      </button>
                                    </div>
                                  )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 align-top text-[11px] text-slate-600 space-y-0.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="text-slate-400">Lead:</span>{" "}
                          <span className="font-medium text-slate-700">
                            {r.leadDateLabel}
                          </span>
                        </div>
                        {r.advanceDateLabel && (
                          <div>
                            <span className="text-slate-400">Adv:</span>{" "}
                            <span className="font-medium text-[#0a6c7a]">
                              {r.advanceDateLabel}
                            </span>
                          </div>
                        )}
                        {r.finalPaymentDateLabel && (
                          <div>
                            <span className="text-slate-400">Final:</span>{" "}
                            <span className="font-medium text-emerald-700">
                              {r.finalPaymentDateLabel}
                            </span>
                          </div>
                        )}
                        {r.jobDateLabel && (
                          <div>
                            <span className="text-slate-400">Job:</span>{" "}
                            <span className="font-medium text-slate-700">
                              {r.jobDateLabel}
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page <strong>{safePage}</strong> of <strong>{totalPages}</strong>{" "}
              ({filteredRecords.length} records)
            </span>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Received Remaining Hand Cash from Cleaner Modal */}
      {handoverTarget && (
        <div
          className="fixed inset-0 z-[140] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => {
            if (!verifyingHandover) setHandoverTarget(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in"
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Banknote className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-bold">
                    Confirm Cash Received from Cleaner
                  </div>
                  <div className="text-[11px] text-[#9ed6e0] font-mono">
                    {handoverTarget.jobId || handoverTarget.leadId} &bull;{" "}
                    {handoverTarget.cleanerName || "Cleaner"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={verifyingHandover}
                onClick={() => setHandoverTarget(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Hand Cash Collected:</span>
                  <strong className="font-mono text-slate-900">
                    {formatAud(handoverTarget.cashHeldByCleaner)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">
                    Cleaner Commission (Kept):
                  </span>
                  <strong className="font-mono text-[#0a6c7a]">
                    {formatAud(handoverTarget.cleanerCommission)}
                  </strong>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm">
                  <span className="font-bold text-slate-900">
                    Remaining to Receive:
                  </span>
                  <strong className="font-mono text-emerald-700">
                    {formatAud(handoverTarget.cleanerReturnsToCompany)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Handover Reference / Note (optional)
                </label>
                <input
                  type="text"
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder="e.g. Received via PayID / Cash handed over at office"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                />
              </div>

              {handoverError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {handoverError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={verifyingHandover}
                  onClick={() => setHandoverTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={verifyingHandover}
                  onClick={async () => {
                    setVerifyingHandover(true);
                    setHandoverError(null);
                    const fd = new FormData();
                    fd.set(
                      "paymentIds",
                      handoverTarget.pendingHandoverPaymentIds.join(",")
                    );
                    if (handoverNote.trim()) {
                      fd.set("handoverNote", handoverNote.trim());
                    }
                    const res = await verifyCashHandoverSafeAction(fd);
                    setVerifyingHandover(false);
                    if (!res.ok) {
                      setHandoverError(
                        res.error || "Could not verify cleaner cash handover."
                      );
                      return;
                    }
                    setHandoverTarget(null);
                    router.refresh();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {verifyingHandover ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Confirming...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm Received
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Download Time Frame & Custom Date Range Modal */}
      {downloadOpen && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => setDownloadOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in"
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-bold">
                    Download Payment Records
                  </div>
                  <div className="text-[11px] text-[#9ed6e0]">
                    Choose a time frame or select custom dates
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDownloadOpen(false)}
                aria-label="Close download options"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Mode Switcher: Quick Time Frame vs Custom Dates */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setDownloadMode("preset")}
                  className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    downloadMode === "preset"
                      ? "bg-[#0a6c7a] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Quick Time Frame
                </button>
                <button
                  type="button"
                  onClick={() => setDownloadMode("custom")}
                  className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                    downloadMode === "custom"
                      ? "bg-[#0a6c7a] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Select Custom Dates
                </button>
              </div>

              {downloadMode === "preset" ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600">
                    Select Time Frame
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {RANGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setDownloadPreset(opt.key)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition cursor-pointer ${
                          downloadPreset === opt.key
                            ? "bg-[#e9f6f8] border-[#0a6c7a] text-[#07222b] ring-1 ring-[#0a6c7a]"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      From Date
                    </label>
                    <ModernDatePicker
                      mode="date"
                      value={customFromDate}
                      onChange={setCustomFromDate}
                      allowClear={false}
                      placeholder="Start date"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      To Date
                    </label>
                    <ModernDatePicker
                      mode="date"
                      value={customToDate}
                      onChange={setCustomToDate}
                      allowClear={false}
                      placeholder="End date"
                    />
                  </div>
                </div>
              )}

              {/* Live Export Preview */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    {exportPreviewRows.length} record(s) matched
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Excel-compatible CSV (UTF-8)
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase text-slate-400">
                    Total Collected
                  </div>
                  <div className="font-mono font-bold text-emerald-700">
                    {formatAud(exportPreviewCollected)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDownloadOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#f5b841]" />
                  Download CSV ({exportPreviewRows.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
