import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { crmInvoices, jobs, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { SydneyClockPill } from "@/components/SydneyClockPill";
import {
  CrmInvoicesClient,
  type JobOptionItem,
  type SerializedCrmInvoice,
} from "@/components/CrmInvoicesClient";
import {
  getInvoiceNumberingState,
  parseInvoiceLineItems,
  type CrmInvoiceStatus,
} from "@/lib/crm-invoices";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Award,
  FileSignature,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { redirect } from "next/navigation";

export default async function InvoicesPage() {
  const user = await requireUser();

  // Strictly for Sales (view + download only), Admin (Owner/Manager), and Developer
  const isAdminOrDev =
    user.groups.includes("DEVELOPER") ||
    user.groups.includes("OWNER") ||
    user.groups.includes("MANAGER");
  const isSales = user.groups.includes("SALES_REP");

  if (!isAdminOrDev && !isSales) {
    redirect("/");
  }

  const canViewFinance = hasPermission(user, "finance:view");
  const canViewRecords = hasPermission(user, "finance:records");
  const canManageCommissions = hasPermission(user, "commissions:manage");
  const canViewAudit = hasPermission(user, "audit:read");
  const canManageContracts = hasPermission(user, "contracts:manage");

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [rawInvoices, numberingState, recentJobs, allLeads] = await Promise.all([
    db.select().from(crmInvoices).orderBy(desc(crmInvoices.createdAt)),
    getInvoiceNumberingState(db),
    isAdminOrDev
      ? db
          .select({
            id: jobs.id,
            leadId: jobs.leadId,
            serviceType: jobs.serviceType,
            totalAmount: jobs.totalAmount,
            scheduledDate: jobs.scheduledDate,
          })
          .from(jobs)
          .orderBy(desc(jobs.createdAt))
          .limit(60)
      : Promise.resolve([]),
    isAdminOrDev
      ? db
          .select({
            id: leads.id,
            customerName: leads.customerName,
          })
          .from(leads)
      : Promise.resolve([]),
  ]);

  const leadNameMap = new Map(allLeads.map((l) => [l.id, l.customerName]));

  const serializedInvoices: SerializedCrmInvoice[] = rawInvoices.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    invoiceType: inv.invoiceType === "DEPOSIT" ? "DEPOSIT" : "FINAL",
    status: (inv.status || "ISSUED") as CrmInvoiceStatus,
    isTest: Boolean(inv.isTest),
    leadId: inv.leadId,
    jobId: inv.jobId,
    customerName: inv.customerName,
    customerEmail: inv.customerEmail,
    customerPhone: inv.customerPhone,
    serviceAddress: inv.serviceAddress,
    serviceType: inv.serviceType,
    preferredDate: inv.preferredDate,
    lineItems: parseInvoiceLineItems(inv.lineItemsJson),
    subtotalExGst: Number(inv.subtotalExGst || 0),
    gstAmount: Number(inv.gstAmount || 0),
    totalIncGst: Number(inv.totalIncGst || 0),
    amountPaid: Number(inv.amountPaid || 0),
    balanceDue: Number(inv.balanceDue || 0),
    paymentMethod: inv.paymentMethod,
    paidAt: inv.paidAt,
    dueDate: inv.dueDate,
    notes: inv.notes,
    lastSentAt: inv.lastSentAt,
    lastSentTo: inv.lastSentTo,
    createdAt: inv.createdAt,
    createdAtFormatted: formatDateTime(inv.createdAt),
    lastSentAtFormatted: inv.lastSentAt ? formatDateTime(inv.lastSentAt) : null,
  }));

  const jobsList: JobOptionItem[] = recentJobs.map((j) => ({
    id: j.id,
    customerName: (j.leadId ? leadNameMap.get(j.leadId) : null) || "Valued Customer",
    serviceType: j.serviceType,
    totalAmount: Number(j.totalAmount || 0),
    scheduledDate: j.scheduledDate,
  }));

  const depositCount = serializedInvoices.filter((i) => i.invoiceType === "DEPOSIT").length;
  const finalCount = serializedInvoices.filter((i) => i.invoiceType === "FINAL").length;
  const paidCount = serializedInvoices.filter((i) => i.status === "PAID").length;

  return (
    <AppShell user={user} activePath="/invoices">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-[#0a6c7a]" />
              Billing &amp; Legal — Invoices
            </h1>
            <p className="text-sm text-slate-500">
              Australian Tax Invoice archive for all Deposit &amp; Final Invoices
              {isAdminOrDev
                ? " — look up, download PDF, edit, email clients, and manage ATO numbering."
                : " — look up and download official PDF copies."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
              ATO Tax Invoice • AUD
            </span>
            <SydneyClockPill variant="light" />
          </div>
        </div>

        {/* Billing & Legal Pill Tab Switcher */}
        <div className="max-w-full">
          <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-2xl p-1 shadow-xs">
            {canViewFinance && (
              <Link
                href="/finance"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <Wallet className="w-4 h-4 shrink-0" />
                Finance
              </Link>
            )}
            <Link
              href="/invoices"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 bg-[#0a6c7a] text-white shadow-xs transition"
            >
              <FileText className="w-4 h-4 shrink-0" />
              Invoices
            </Link>
            {canViewFinance && canViewRecords && (
              <Link
                href="/finance?tab=records"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Records
              </Link>
            )}
            {canViewFinance && canManageCommissions && (
              <Link
                href="/finance?tab=commissions"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <Award className="w-4 h-4 shrink-0" />
                Sales Payouts &amp; Commissions
              </Link>
            )}
            {canManageContracts && (
              <Link
                href="/contracts"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <FileSignature className="w-4 h-4 shrink-0" />
                Contracts
              </Link>
            )}
            {canViewAudit && (
              <Link
                href="/finance?tab=audit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Audit Log
              </Link>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Total Invoices</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {serializedInvoices.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Deposit Invoices</div>
            <div className="text-2xl font-bold text-sky-700 mt-1">{depositCount}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Final Invoices</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">{finalCount}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Paid in Full</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{paidCount}</div>
          </div>
        </div>

        <CrmInvoicesClient
          invoices={serializedInvoices}
          jobsList={jobsList}
          canEdit={isAdminOrDev}
          numberingState={numberingState}
        />
      </div>
    </AppShell>
  );
}
