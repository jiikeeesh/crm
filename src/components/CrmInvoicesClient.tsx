"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  Mail,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  createCrmInvoiceFromJobAction,
  resetTestInvoicesAction,
  sendCrmInvoiceEmailAction,
  setInvoiceNumberingModeAction,
  updateCrmInvoiceAction,
} from "@/actions/invoices";
import type {
  CrmInvoiceLineItem,
  CrmInvoiceStatus,
  InvoiceNumberingMode,
} from "@/lib/crm-invoices";

export interface SerializedCrmInvoice {
  id: string;
  invoiceNumber: string;
  invoiceType: "DEPOSIT" | "FINAL";
  status: CrmInvoiceStatus;
  isTest: boolean;
  leadId: string | null;
  jobId: string | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  serviceAddress: string;
  serviceType: string;
  preferredDate: string | null;
  lineItems: CrmInvoiceLineItem[];
  subtotalExGst: number;
  gstAmount: number;
  totalIncGst: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: string | null;
  paidAt: string | null;
  dueDate: string | null;
  notes: string | null;
  lastSentAt: string | null;
  lastSentTo: string | null;
  createdAt: string;
  createdAtFormatted: string;
  lastSentAtFormatted: string | null;
}

export interface JobOptionItem {
  id: string;
  customerName: string;
  serviceType: string;
  totalAmount: number;
  scheduledDate: string;
}

interface Props {
  invoices: SerializedCrmInvoice[];
  jobsList: JobOptionItem[];
  canEdit: boolean; // true for Admin (OWNER/MANAGER) & DEVELOPER; false for SALES_REP (view + download only)
  numberingState: {
    mode: InvoiceNumberingMode;
    year: string;
    lastSeq: number;
    nextNumberPreview: string;
    testCount: number;
    liveCount: number;
  };
}

function fmtAud(n: number): string {
  return `A$${Number(n || 0).toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function CrmInvoicesClient({
  invoices,
  jobsList,
  canEdit,
  numberingState,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "DEPOSIT" | "FINAL">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PAID" | "UNPAID" | "TEST">("ALL");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // View / Edit Modal state
  const [editing, setEditing] = useState<SerializedCrmInvoice | null>(null);
  const [viewing, setViewing] = useState<SerializedCrmInvoice | null>(null);

  // Editable form state
  const [fCustomerName, setFCustomerName] = useState("");
  const [fCustomerEmail, setFCustomerEmail] = useState("");
  const [fCustomerPhone, setFCustomerPhone] = useState("");
  const [fAddress, setFAddress] = useState("");
  const [fService, setFService] = useState("");
  const [fPrefDate, setFPrefDate] = useState("");
  const [fStatus, setFStatus] = useState<CrmInvoiceStatus>("ISSUED");
  const [fAmountPaid, setFAmountPaid] = useState("0");
  const [fPayMethod, setFPayMethod] = useState("");
  const [fDueDate, setFDueDate] = useState("");
  const [fNotes, setFNotes] = useState("");
  const [fItems, setFItems] = useState<CrmInvoiceLineItem[]>([]);

  // Generate from Job modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selJobId, setSelJobId] = useState(jobsList[0]?.id || "");
  const [selInvType, setSelInvType] = useState<"DEPOSIT" | "FINAL">("FINAL");

  // Reset confirmation modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTargetMode, setResetTargetMode] = useState<InvoiceNumberingMode>("LIVE");
  const [confirmResetChecked, setConfirmResetChecked] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (typeFilter !== "ALL" && inv.invoiceType !== typeFilter) return false;
      if (statusFilter === "PAID" && inv.status !== "PAID") return false;
      if (statusFilter === "UNPAID" && (inv.status === "PAID" || inv.status === "VOID")) return false;
      if (statusFilter === "TEST" && !inv.isTest) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.customerEmail || "").toLowerCase().includes(q) ||
        (inv.jobId || "").toLowerCase().includes(q) ||
        (inv.leadId || "").toLowerCase().includes(q) ||
        inv.serviceType.toLowerCase().includes(q) ||
        inv.serviceAddress.toLowerCase().includes(q)
      );
    });
  }, [invoices, query, typeFilter, statusFilter]);

  function openEdit(inv: SerializedCrmInvoice) {
    setEditing(inv);
    setFCustomerName(inv.customerName);
    setFCustomerEmail(inv.customerEmail || "");
    setFCustomerPhone(inv.customerPhone || "");
    setFAddress(inv.serviceAddress);
    setFService(inv.serviceType);
    setFPrefDate(inv.preferredDate || "");
    setFStatus(inv.status);
    setFAmountPaid(String(inv.amountPaid ?? 0));
    setFPayMethod(inv.paymentMethod || "");
    setFDueDate(inv.dueDate || "");
    setFNotes(inv.notes || "");
    setFItems(
      inv.lineItems.length > 0
        ? inv.lineItems.map((li) => ({ ...li }))
        : [{ description: inv.serviceType, qty: 1, rateExGst: inv.subtotalExGst }]
    );
  }

  const liveSubEx = fItems.reduce(
    (s, li) => s + Math.max(1, Number(li.qty) || 1) * (Number(li.rateExGst) || 0),
    0
  );
  const liveGst = Number((liveSubEx * 0.1).toFixed(2));
  const liveTotal = Number((liveSubEx + liveGst).toFixed(2));
  const liveBalance = Math.max(0, Number((liveTotal - (Number(fAmountPaid) || 0)).toFixed(2)));

  function handleSaveEdit() {
    if (!editing) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await updateCrmInvoiceAction({
        id: editing.id,
        customerName: fCustomerName,
        customerEmail: fCustomerEmail,
        customerPhone: fCustomerPhone,
        serviceAddress: fAddress,
        serviceType: fService,
        preferredDate: fPrefDate,
        status: fStatus,
        amountPaid: Number(fAmountPaid) || 0,
        paymentMethod: fPayMethod,
        dueDate: fDueDate,
        notes: fNotes,
        lineItems: fItems,
      });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `Invoice ${editing.invoiceNumber} updated successfully.`,
        });
        setEditing(null);
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.error || "Failed to update invoice." });
      }
    });
  }

  function handleSendEmail(inv: SerializedCrmInvoice) {
    if (!inv.customerEmail) {
      setFeedback({
        type: "err",
        text: `Invoice ${inv.invoiceNumber} has no client email address. Edit the invoice to add an email first.`,
      });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await sendCrmInvoiceEmailAction({ id: inv.id });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `Tax Invoice ${inv.invoiceNumber} (with PDF attached) emailed to ${res.sentTo}.`,
        });
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.error || "Failed to email invoice." });
      }
    });
  }

  function handleGenerateFromJob() {
    if (!selJobId) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await createCrmInvoiceFromJobAction({
        jobId: selJobId,
        invoiceType: selInvType,
      });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `${selInvType === "DEPOSIT" ? "Deposit" : "Final"} Tax Invoice ${res.invoiceNumber} stored and ready.`,
        });
        setShowCreateModal(false);
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.error || "Failed to generate invoice." });
      }
    });
  }

  function handleResetSequence() {
    if (!confirmResetChecked) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await resetTestInvoicesAction({ targetMode: resetTargetMode });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `Cleared ${res.deletedTestCount ?? 0} test invoice(s). Mode set to ${resetTargetMode}. Next invoice number: ${res.nextNumberPreview}`,
        });
        setShowResetModal(false);
        setConfirmResetChecked(false);
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.error || "Reset failed." });
      }
    });
  }

  function handleToggleMode(mode: InvoiceNumberingMode) {
    setFeedback(null);
    startTransition(async () => {
      const res = await setInvoiceNumberingModeAction({ mode });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: `Australian Tax Invoice numbering switched to ${mode} mode.`,
        });
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.error || "Could not switch mode." });
      }
    });
  }

  return (
    <div className="space-y-5">
      {/* ATO Numbering Mode Banner + Reset Controls */}
      <div
        className={`rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          numberingState.mode === "TEST"
            ? "bg-amber-50/90 border-amber-300 text-amber-950"
            : "bg-emerald-50/80 border-emerald-200 text-emerald-950"
        }`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                numberingState.mode === "TEST"
                  ? "bg-amber-200 text-amber-950"
                  : "bg-emerald-200 text-emerald-950"
              }`}
            >
              {numberingState.mode === "TEST"
                ? "Test Numbering Active"
                : "Live ATO Numbering Active"}
            </span>
            <span className="font-mono text-xs font-bold">
              Next Invoice #: {numberingState.nextNumberPreview}
            </span>
          </div>
          <p className="text-xs opacity-85">
            Australian Tax Invoice sequential standard (ABN 69 671 705 552 • 10% GST).{" "}
            {numberingState.mode === "TEST"
              ? "Invoices are currently issued with TEST-INV numbering so you can reset and start fresh at SK-INV-" +
                numberingState.year +
                "-0001 when going live."
              : "Production sequential numbering is active."}
            {!canEdit && (
              <span className="ml-1 font-semibold">
                (Sales Access: View &amp; Download PDF only)
              </span>
            )}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              disabled={isPending || jobsList.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer transition disabled:opacity-50"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Generate from Job
            </button>
            <button
              type="button"
              onClick={() =>
                handleToggleMode(numberingState.mode === "TEST" ? "LIVE" : "TEST")
              }
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer transition"
            >
              Switch to {numberingState.mode === "TEST" ? "LIVE" : "TEST"}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetTargetMode("LIVE");
                setConfirmResetChecked(false);
                setShowResetModal(true);
              }}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Test &amp; Start Fresh
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Look up by Invoice #, Client Name, Email, Job ID, Lead ID, or Service..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "DEPOSIT", "FINAL"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                  typeFilter === t
                    ? "bg-[#0a6c7a] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t === "ALL"
                  ? "All Types"
                  : t === "DEPOSIT"
                    ? "Deposit Invoices"
                    : "Final Invoices"}
              </button>
            ))}
            {(["ALL", "PAID", "UNPAID", "TEST"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                  statusFilter === s
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {s === "ALL"
                  ? "All Status"
                  : s === "PAID"
                    ? "Paid"
                    : s === "UNPAID"
                      ? "Unpaid"
                      : "Test Only"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Invoices List — Mobile/Tablet Cards */}
      <div className="lg:hidden space-y-3">
        {filtered.map((inv) => (
          <div
            key={inv.id}
            className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-sm font-bold text-[#0a6c7a]">
                    {inv.invoiceNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      inv.invoiceType === "DEPOSIT"
                        ? "bg-sky-100 text-sky-800"
                        : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {inv.invoiceType}
                  </span>
                  {inv.isTest && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                      TEST
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-1">
                  {inv.customerName}
                </div>
                <div className="text-xs text-slate-500">{inv.serviceType}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-slate-900">
                  {fmtAud(inv.totalIncGst)}
                </div>
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    inv.status === "PAID"
                      ? "bg-emerald-100 text-emerald-800"
                      : inv.status === "VOID"
                        ? "bg-slate-200 text-slate-600"
                        : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {inv.status}
                </span>
              </div>
            </div>

            <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
              <span>Paid: {fmtAud(inv.amountPaid)}</span>
              <span>Balance: {fmtAud(inv.balanceDue)}</span>
              {inv.jobId && (
                <Link href={`/jobs/${inv.jobId}`} className="text-[#0a6c7a] underline">
                  {inv.jobId}
                </Link>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setViewing(inv)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                View
              </button>
              <a
                href={`/api/invoices/${inv.id}/pdf`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] text-white text-xs font-semibold hover:bg-[#085864]"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </a>
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => openEdit(inv)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendEmail(inv)}
                    disabled={isPending}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-400">
            No stored invoices match your filter. Deposit and Final invoices are
            saved here automatically when payments are recorded or invoices are issued.
          </div>
        )}
      </div>

      {/* Invoices Table — Desktop */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice # (ATO)</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Client &amp; Service</th>
                <th className="px-4 py-3">Ref</th>
                <th className="px-4 py-3 text-right">Total (Incl. GST)</th>
                <th className="px-4 py-3 text-right">Paid / Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs font-bold text-[#0a6c7a]">
                      {inv.invoiceNumber}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {inv.createdAtFormatted}
                    </div>
                    {inv.isTest && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                        TEST
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        inv.invoiceType === "DEPOSIT"
                          ? "bg-sky-100 text-sky-800"
                          : "bg-indigo-100 text-indigo-800"
                      }`}
                    >
                      {inv.invoiceType === "DEPOSIT" ? "Deposit" : "Final"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {inv.customerName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {inv.serviceType}
                      {inv.customerEmail ? ` • ${inv.customerEmail}` : ""}
                    </div>
                    {inv.lastSentAtFormatted && (
                      <div className="text-[11px] text-emerald-700 mt-0.5">
                        Emailed {inv.lastSentAtFormatted}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono">
                    {inv.jobId ? (
                      <Link
                        href={`/jobs/${inv.jobId}`}
                        className="text-[#0a6c7a] hover:underline block"
                      >
                        {inv.jobId}
                      </Link>
                    ) : null}
                    {inv.leadId ? (
                      <Link
                        href={`/leads/${inv.leadId}`}
                        className="text-slate-500 hover:underline block"
                      >
                        {inv.leadId}
                      </Link>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    {fmtAud(inv.totalIncGst)}
                    <div className="text-[11px] font-normal text-slate-400">
                      GST {fmtAud(inv.gstAmount)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-xs">
                    <div className="font-semibold text-emerald-700">
                      {fmtAud(inv.amountPaid)}
                    </div>
                    <div className="text-slate-500">
                      Due: {fmtAud(inv.balanceDue)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        inv.status === "PAID"
                          ? "bg-emerald-100 text-emerald-800"
                          : inv.status === "VOID"
                            ? "bg-slate-200 text-slate-600"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewing(inv)}
                        title="Look up invoice details"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <a
                        href={`/api/invoices/${inv.id}/pdf`}
                        title="Download Tax Invoice PDF"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </a>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(inv)}
                            title="Edit invoice"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendEmail(inv)}
                            disabled={isPending}
                            title="Email invoice PDF to client"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Email
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-400">
                    No stored invoices found yet. Deposit and Final Tax Invoices
                    are stored here automatically when payments are verified or
                    invoices are issued.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Details Modal (Available to Sales, Admin, Developer) */}
      {viewing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#0a6c7a]" />
                  <h2 className="text-lg font-bold text-slate-900 font-mono">
                    {viewing.invoiceNumber}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                    {viewing.invoiceType}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  ABN 69 671 705 552 • Squeaky Kleaners Pty Ltd
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200">
              <div>
                <div className="text-slate-400 font-semibold uppercase">Client</div>
                <div className="font-bold text-slate-900">{viewing.customerName}</div>
                <div className="text-slate-600">{viewing.customerEmail || "—"}</div>
                <div className="text-slate-600">{viewing.customerPhone || "—"}</div>
              </div>
              <div>
                <div className="text-slate-400 font-semibold uppercase">Service</div>
                <div className="font-bold text-slate-900">{viewing.serviceType}</div>
                <div className="text-slate-600">{viewing.serviceAddress}</div>
                <div className="text-slate-600">
                  Date: {viewing.preferredDate || "—"}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left">Description</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Rate (Ex. GST)</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewing.lineItems.map((li, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {li.description}
                        {li.note && (
                          <div className="text-[11px] text-slate-500 font-normal">
                            {li.note}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">{li.qty}</td>
                      <td className="px-3 py-2 text-right">{fmtAud(li.rateExGst)}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {fmtAud(li.qty * li.rateExGst)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col items-end text-xs space-y-1">
              <div>Subtotal (Excl. GST): <strong>{fmtAud(viewing.subtotalExGst)}</strong></div>
              <div>GST (10%): <strong>{fmtAud(viewing.gstAmount)}</strong></div>
              <div className="text-sm">Total (Incl. GST): <strong>{fmtAud(viewing.totalIncGst)}</strong></div>
              <div className="text-emerald-700">Paid: <strong>{fmtAud(viewing.amountPaid)}</strong></div>
              <div className="text-slate-900">Balance Due: <strong>{fmtAud(viewing.balanceDue)}</strong></div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              <a
                href={`/api/invoices/${viewing.id}/pdf?preview=1`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview PDF
              </a>
              <a
                href={`/api/invoices/${viewing.id}/pdf`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Edit Invoice Modal (Admin & Developer ONLY) */}
      {canEdit && editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Tax Invoice — <span className="font-mono text-[#0a6c7a]">{editing.invoiceNumber}</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Changes immediately update the stored invoice and generated PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Client Name</label>
                <input
                  value={fCustomerName}
                  onChange={(e) => setFCustomerName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Client Email</label>
                <input
                  type="email"
                  value={fCustomerEmail}
                  onChange={(e) => setFCustomerEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Client Phone</label>
                <input
                  value={fCustomerPhone}
                  onChange={(e) => setFCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Service Type</label>
                <input
                  value={fService}
                  onChange={(e) => setFService(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Service Address</label>
                <input
                  value={fAddress}
                  onChange={(e) => setFAddress(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Invoice Status</label>
                <select
                  value={fStatus}
                  onChange={(e) => setFStatus(e.target.value as CrmInvoiceStatus)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="ISSUED">ISSUED (Unpaid)</option>
                  <option value="PAID">PAID</option>
                  <option value="VOID">VOID</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount Paid (AUD Incl. GST)</label>
                <input
                  type="number"
                  step="0.01"
                  value={fAmountPaid}
                  onChange={(e) => setFAmountPaid(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Service Date</label>
                <input
                  value={fPrefDate}
                  onChange={(e) => setFPrefDate(e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={fPayMethod}
                  onChange={(e) => setFPayMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Not specified</option>
                  <option value="SQUARE">Square Online</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CASH_TO_COMPANY">Cash Paid to Company</option>
                  <option value="CASH_TO_CLEANER">Hand Cash (Cleaner)</option>
                </select>
              </div>
            </div>

            {/* Editable Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 uppercase">
                  Line Items (Excl. GST)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setFItems([...fItems, { description: "", qty: 1, rateExGst: 0 }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0a6c7a] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Line Item
                </button>
              </div>
              <div className="space-y-2">
                {fItems.map((li, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200"
                  >
                    <input
                      value={li.description}
                      onChange={(e) => {
                        const copy = [...fItems];
                        copy[idx] = { ...copy[idx], description: e.target.value };
                        setFItems(copy);
                      }}
                      placeholder="Item description"
                      className="col-span-6 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="number"
                      min="1"
                      value={li.qty}
                      onChange={(e) => {
                        const copy = [...fItems];
                        copy[idx] = { ...copy[idx], qty: Math.max(1, Number(e.target.value) || 1) };
                        setFItems(copy);
                      }}
                      className="col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-right"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={li.rateExGst}
                      onChange={(e) => {
                        const copy = [...fItems];
                        copy[idx] = { ...copy[idx], rateExGst: Number(e.target.value) || 0 };
                        setFItems(copy);
                      }}
                      placeholder="Ex. GST"
                      className="col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-right"
                    />
                    <button
                      type="button"
                      onClick={() => setFItems(fItems.filter((_, i) => i !== idx))}
                      disabled={fItems.length <= 1}
                      className="col-span-1 flex justify-center text-rose-500 hover:text-rose-700 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 flex flex-wrap justify-between gap-2 text-xs">
              <div>Subtotal (Ex. GST): <strong>{fmtAud(liveSubEx)}</strong></div>
              <div>GST (10%): <strong>{fmtAud(liveGst)}</strong></div>
              <div>Total (Incl. GST): <strong className="text-[#0a6c7a]">{fmtAud(liveTotal)}</strong></div>
              <div>Balance Due: <strong>{fmtAud(liveBalance)}</strong></div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={isPending}
                className="px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isPending ? "Saving..." : "Save Invoice Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate from Job Modal */}
      {canEdit && showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                Generate Tax Invoice from Job
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Job</label>
                <select
                  value={selJobId}
                  onChange={(e) => setSelJobId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {jobsList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.id} — {j.customerName} ({j.serviceType} • {fmtAud(j.totalAmount)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Invoice Type</label>
                <select
                  value={selInvType}
                  onChange={(e) => setSelInvType(e.target.value as "DEPOSIT" | "FINAL")}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="DEPOSIT">Deposit Tax Invoice</option>
                  <option value="FINAL">Final Tax Invoice</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerateFromJob}
                disabled={isPending || !selJobId}
                className="px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isPending ? "Generating..." : "Create & Store Invoice"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Test Invoices & Start Fresh Numbering Modal */}
      {canEdit && showResetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-rose-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-rose-900 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                Reset Test Invoices &amp; Start Fresh
              </h2>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently delete all <strong>{numberingState.testCount}</strong>{" "}
              test invoice(s) marked <span className="font-mono font-bold">TEST-INV-*</span>{" "}
              and reset the invoice sequence so your next real invoice starts fresh at{" "}
              <span className="font-mono font-bold">
                {resetTargetMode === "LIVE"
                  ? `SK-INV-${numberingState.year}-0001`
                  : `TEST-INV-${numberingState.year}-0001`}
              </span>
              . Live production invoices are never deleted.
            </p>
            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-700">
                Mode After Reset
              </label>
              <select
                value={resetTargetMode}
                onChange={(e) => setResetTargetMode(e.target.value as InvoiceNumberingMode)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="LIVE">
                  Start LIVE Production Numbering (SK-INV-{numberingState.year}-0001)
                </option>
                <option value="TEST">
                  Stay in TEST Mode (TEST-INV-{numberingState.year}-0001)
                </option>
              </select>
            </div>
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer bg-rose-50 p-3 rounded-xl border border-rose-200">
              <input
                type="checkbox"
                checked={confirmResetChecked}
                onChange={(e) => setConfirmResetChecked(e.target.checked)}
                className="mt-0.5 rounded border-rose-400"
              />
              <span>
                I confirm I want to clear all test invoices and start fresh with{" "}
                <strong>{resetTargetMode}</strong> sequential numbering.
              </span>
            </label>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetSequence}
                disabled={isPending || !confirmResetChecked}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isPending ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
