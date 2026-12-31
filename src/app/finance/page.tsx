import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  auditLogs,
  cleaners,
  commissionEntries,
  jobs,
  leads,
  payments,
  refundRequests,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import { PillPagination } from "@/components/PillPagination";
import { StripeInvoicesPanel } from "@/components/StripeInvoicesPanel";
import { SydneyClockPill } from "@/components/SydneyClockPill";
import {
  BillingRecordsPanel,
  type BillingRecordRow,
} from "@/components/BillingRecordsPanel";
import { DeletePaymentButton } from "@/components/DeletePaymentButton";
import {
  RefundPaymentButton,
  ReviewRefundRequestButtons,
} from "@/components/RefundPaymentButton";
import {
  clearAllAuditLogsAction,
  deleteAuditLogAction,
  markCommissionEntryPaidAction,
  markCommissionPaidAction,
  recordPaymentAction,
  recordPaymentAdjustmentAction,
  updatePaymentAction,
  verifyCashHandoverAction,
} from "@/actions/finance";
import {
  formatCurrency,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import { AlertTriangle, Award, CheckCircle2, FileSignature, FileSpreadsheet, FileText, Lock, ShieldCheck, Trash2, Wallet, X } from "lucide-react";

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const user = await requirePagePermission("finance:view");
  const sp = await searchParams;
  const canRecord = hasPermission(user, "finance:record");
  const canReconcile = hasPermission(user, "finance:reconcile");
  const canAdjust = hasPermission(user, "finance:adjust");
  const canManagePayments = hasPermission(user, "records:delete");
  const canRequestRefund = hasPermission(user, "payments:refund_request");
  const canApproveRefund = hasPermission(user, "payments:refund_approve");
  const canViewRecords = hasPermission(user, "finance:records");
  const canViewAudit = hasPermission(user, "audit:read");
  const canManageContracts = hasPermission(user, "contracts:manage");
  const canManageCommissions = hasPermission(user, "commissions:manage");
  const isDeveloper = user.groups.includes("DEVELOPER");
  const activeTab =
    sp.tab === "records" && canViewRecords
      ? "records"
      : sp.tab === "commissions" && canManageCommissions
        ? "commissions"
        : sp.tab === "audit" && canViewAudit
          ? "audit"
          : "finance";

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [
    allPayments,
    allJobs,
    allLeads,
    allCleaners,
    allUsers,
    devGroups,
    rawAudits,
    leadQuoteAudits,
    allRefundReqs,
    allCommissionEntries,
  ] = await Promise.all([
    db.select().from(payments).orderBy(desc(payments.recordedAt)),
    db.select().from(jobs).orderBy(desc(jobs.updatedAt)),
    db.select().from(leads).orderBy(desc(leads.createdAt)),
    db.select().from(cleaners),
    db.select().from(users),
    db
      .select({ userId: userGroups.userId })
      .from(userGroups)
      .where(eq(userGroups.groupId, "DEVELOPER")),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(75),
    activeTab === "records"
      ? db
          .select({
            entityId: auditLogs.entityId,
            action: auditLogs.action,
            details: auditLogs.details,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .where(
            inArray(auditLogs.action, [
              "WEBSITE_LEAD_SYNCED",
              "LEAD_CREATED",
              "LEAD_UPDATED",
              "LEAD_QUOTE_SENT",
              "LEAD_AUTO_QUOTE_SENT",
            ])
          )
          .orderBy(asc(auditLogs.createdAt))
      : Promise.resolve([]),
    db.select().from(refundRequests).orderBy(desc(refundRequests.requestedAt)),
    db
      .select()
      .from(commissionEntries)
      .orderBy(desc(commissionEntries.createdAt)),
  ]);

  const pendingCommissionJobs = allJobs.filter(
    (j) => !j.commissionPaid && j.commissionAmount > 0
  );
  const eligibleSplitsCount = allCommissionEntries.filter(
    (c) => c.status === "ELIGIBLE"
  ).length;

  const pendingRefundReqs = allRefundReqs.filter((r) => r.status === "PENDING");

  // Build Lead & Job Payment Records when Records tab is active
  const billingRecords: BillingRecordRow[] = [];
  if (activeTab === "records") {
    const firstQuotedByLead = new Map<string, number>();
    for (const a of leadQuoteAudits) {
      if (!a.entityId || firstQuotedByLead.has(a.entityId)) continue;
      try {
        const parsed = a.details ? (JSON.parse(a.details) as { quotedAmount?: number }) : null;
        const amt = Number(parsed?.quotedAmount);
        if (Number.isFinite(amt) && amt > 0) {
          firstQuotedByLead.set(a.entityId, amt);
        }
      } catch {
        // ignore malformed JSON
      }
    }

    const jobByLeadId = new Map<string, (typeof allJobs)[number]>();
    for (const j of allJobs) {
      if (!jobByLeadId.has(j.leadId)) {
        jobByLeadId.set(j.leadId, j);
      }
    }

    const paymentsByLeadId = new Map<string, (typeof allPayments)>();
    for (const p of allPayments) {
      const targetLeadId =
        p.leadId || (p.jobId ? allJobs.find((j) => j.id === p.jobId)?.leadId : null);
      if (!targetLeadId) continue;
      const arr = paymentsByLeadId.get(targetLeadId) || [];
      arr.push(p);
      paymentsByLeadId.set(targetLeadId, arr);
    }

    const cleanerNameById = new Map(allCleaners.map((c) => [c.id, c.name]));

    const isCashMethod = (m: string) => {
      const u = (m || "").toUpperCase();
      return (
        u === "CASH_TO_CLEANER" ||
        u === "CASH_TO_COMPANY" ||
        u === "HAND_CASH" ||
        u.includes("CASH")
      );
    };

    const isCleanerHandCash = (m: string) => {
      const u = (m || "").toUpperCase();
      return u === "CASH_TO_CLEANER" || u === "HAND_CASH";
    };

    for (const lead of allLeads) {
      const job = jobByLeadId.get(lead.id) || null;
      const leadPayments = paymentsByLeadId.get(lead.id) || [];

      const firstQuotedPrice =
        firstQuotedByLead.get(lead.id) ?? lead.quotedAmount ?? 0;
      const finalQuotedPrice = job ? job.totalAmount : lead.quotedAmount ?? 0;

      let advancePaid = 0;
      let advanceQr = 0;
      let advanceCash = 0;
      let remainingQrOnline = 0;
      let remainingHandCash = 0;
      let cashCollectedByCleaner = 0;
      const pendingHandoverPaymentIds: string[] = [];
      let hasRemittedHandover = false;
      let latestHandoverVerifiedIso: string | null = null;
      let earliestAdvanceIso: string | null = null;
      let latestFinalPayIso: string | null = null;

      for (const p of leadPayments) {
        if (isCleanerHandCash(p.method)) {
          cashCollectedByCleaner += p.amount;
          if (
            p.status === "CASH_HELD_BY_CLEANER" ||
            p.status === "REMITTANCE_PENDING"
          ) {
            pendingHandoverPaymentIds.push(p.id);
          } else if (p.status === "REMITTED" || p.status === "VERIFIED") {
            hasRemittedHandover = true;
            const vAt = p.handoverVerifiedAt || p.recordedAt;
            if (!latestHandoverVerifiedIso || vAt > latestHandoverVerifiedIso) {
              latestHandoverVerifiedIso = vAt;
            }
          }
        }
        if (p.kind === "DEPOSIT") {
          advancePaid += p.amount;
          if (isCashMethod(p.method)) advanceCash += p.amount;
          else advanceQr += p.amount;
          if (!earliestAdvanceIso || p.recordedAt < earliestAdvanceIso) {
            earliestAdvanceIso = p.recordedAt;
          }
        } else {
          if (isCashMethod(p.method)) {
            remainingHandCash += p.amount;
          } else {
            remainingQrOnline += p.amount;
          }
          if (!latestFinalPayIso || p.recordedAt > latestFinalPayIso) {
            latestFinalPayIso = p.recordedAt;
          }
        }
      }

      if (
        advancePaid === 0 &&
        lead.depositStatus === "VERIFIED" &&
        lead.depositAmount > 0
      ) {
        advancePaid = lead.depositAmount;
        advanceQr = lead.depositAmount;
        earliestAdvanceIso = lead.depositVerifiedAt || lead.updatedAt;
      }

      const advanceMethod =
        advancePaid <= 0
          ? "None"
          : advanceCash > 0 && advanceQr > 0
            ? "QR + Cash"
            : advanceCash > 0
              ? "Hand Cash"
              : "QR / Online";

      const totalPaid = Number(
        (advancePaid + remainingQrOnline + remainingHandCash).toFixed(2)
      );
      const balanceDue = Math.max(
        0,
        Number((finalQuotedPrice - totalPaid).toFixed(2))
      );

      const activityDateIso =
        latestFinalPayIso ||
        earliestAdvanceIso ||
        job?.createdAt ||
        lead.createdAt;

      const cleanerCommission = Number(
        (job?.cleanerPayoutAmount || 0).toFixed(2)
      );
      const cleanerCash = Number(cashCollectedByCleaner.toFixed(2));
      const companyGivesCleaner = Number(
        Math.max(0, cleanerCommission - cleanerCash).toFixed(2)
      );
      const cleanerReturnsToCompany = Number(
        Math.max(0, cleanerCash - cleanerCommission).toFixed(2)
      );
      const cleanerName = job?.cleanerId
        ? cleanerNameById.get(job.cleanerId) || job.cleanerId
        : null;

      billingRecords.push({
        leadId: lead.id,
        jobId: job?.id || null,
        customerName: lead.customerName,
        serviceType: lead.serviceType,
        status: job ? job.status : lead.status,
        firstQuotedPrice: Number(firstQuotedPrice.toFixed(2)),
        finalQuotedPrice: Number(finalQuotedPrice.toFixed(2)),
        advancePaid: Number(advancePaid.toFixed(2)),
        advanceMethod,
        remainingQrOnline: Number(remainingQrOnline.toFixed(2)),
        remainingHandCash: Number(remainingHandCash.toFixed(2)),
        totalSquareOnline: Number((advanceQr + remainingQrOnline).toFixed(2)),
        totalHandCash: Number((advanceCash + remainingHandCash).toFixed(2)),
        totalPaid,
        balanceDue,
        cleanerName,
        cleanerCommission,
        cashHeldByCleaner: cleanerCash,
        companyGivesCleaner,
        cleanerReturnsToCompany,
        pendingHandoverPaymentIds,
        handoverVerified:
          cleanerCash > 0 &&
          pendingHandoverPaymentIds.length === 0 &&
          hasRemittedHandover,
        handoverVerifiedLabel: latestHandoverVerifiedIso
          ? formatDateTime(latestHandoverVerifiedIso)
          : null,
        leadDateIso: lead.createdAt,
        leadDateLabel: formatDateTime(lead.createdAt),
        advanceDateIso: earliestAdvanceIso,
        advanceDateLabel: earliestAdvanceIso
          ? formatDateTime(earliestAdvanceIso)
          : null,
        finalPaymentDateIso: latestFinalPayIso,
        finalPaymentDateLabel: latestFinalPayIso
          ? formatDateTime(latestFinalPayIso)
          : null,
        jobDateLabel: job?.scheduledDate || null,
        activityDateIso,
      });
    }

    billingRecords.sort((a, b) =>
      b.activityDateIso.localeCompare(a.activityDateIso)
    );
  }

  const devUserIds = new Set(devGroups.map((g) => g.userId));
  const recentAudits = rawAudits
    .filter((a) => !devUserIds.has(a.actorId))
    .slice(0, 50);

  const userMap = new Map(
    allUsers.map((u) => [u.id, devUserIds.has(u.id) ? "Management" : u.name])
  );
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c]));
  const jobMap = new Map(allJobs.map((j) => [j.id, j]));

  const isCashPaymentMethod = (m: string) => {
    const u = (m || "").toUpperCase();
    return (
      u === "CASH_TO_CLEANER" ||
      u === "CASH_TO_COMPANY" ||
      u === "HAND_CASH" ||
      u.includes("CASH")
    );
  };

  const pendingHandovers = allPayments.filter(
    (p) =>
      p.status === "CASH_HELD_BY_CLEANER" || p.status === "REMITTANCE_PENDING"
  );
  const cashHeldTotal = pendingHandovers.reduce((sum, p) => sum + p.amount, 0);
  const verifiedPayments = allPayments.filter(
    (p) => p.status === "VERIFIED" || p.status === "REMITTED"
  );
  const verifiedTotal = verifiedPayments.reduce((sum, p) => sum + p.amount, 0);
  const squarePayments = verifiedPayments.filter(
    (p) => !isCashPaymentMethod(p.method)
  );
  const squareOnlineTotal = squarePayments.reduce((sum, p) => sum + p.amount, 0);
  const squareDepositTotal = squarePayments
    .filter((p) => p.kind === "DEPOSIT")
    .reduce((sum, p) => sum + p.amount, 0);
  const squareBalanceTotal = squareOnlineTotal - squareDepositTotal;
  const handCashVerifiedTotal = verifiedPayments
    .filter((p) => isCashPaymentMethod(p.method))
    .reduce((sum, p) => sum + p.amount, 0);
  const handCashGrandTotal = handCashVerifiedTotal + cashHeldTotal;

  const PAYMENTS_PAGE_SIZE = 20;
  const totalPaymentPages = Math.max(
    1,
    Math.ceil(allPayments.length / PAYMENTS_PAGE_SIZE)
  );
  const currentPaymentPage = Math.min(
    totalPaymentPages,
    Math.max(1, Number.parseInt(sp.page || "1", 10) || 1)
  );
  const paginatedPayments = allPayments.slice(
    (currentPaymentPage - 1) * PAYMENTS_PAGE_SIZE,
    currentPaymentPage * PAYMENTS_PAGE_SIZE
  );

  return (
    <AppShell user={user} activePath="/finance">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Billing &amp; Legal
            </h1>
            <p className="text-sm text-slate-500">
              All payment entries are locked from silent edits. Cash collected
              by cleaners stays marked as <strong>Cash Held by Cleaner</strong>{" "}
              until daily handover is verified.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
              Currency: AUD
            </span>
            <SydneyClockPill variant="light" />
          </div>
        </div>

        {/* Billing & Legal Pill Tab Switcher (RBAC-gated, wraps cleanly on all screen sizes) */}
        <div className="max-w-full">
          <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-2xl p-1 shadow-xs">
            <Link
              href="/finance"
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                activeTab === "finance"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0" />
              Finance
            </Link>
            <Link
              href="/invoices"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
            >
              <FileText className="w-4 h-4 shrink-0" />
              Invoices
            </Link>
            {canViewRecords && (
              <Link
                href="/finance?tab=records"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "records"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Records
              </Link>
            )}
            {canManageCommissions && (
              <Link
                href="/finance?tab=commissions"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "commissions"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Award className="w-4 h-4 shrink-0" />
                Sales Payouts &amp; Commissions
                {(eligibleSplitsCount > 0 || pendingCommissionJobs.length > 0) && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      activeTab === "commissions"
                        ? "bg-white/20 text-white"
                        : "bg-[#e9f6f8] text-[#0a6c7a]"
                    }`}
                  >
                    {eligibleSplitsCount > 0
                      ? eligibleSplitsCount
                      : pendingCommissionJobs.length}
                  </span>
                )}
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
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "audit"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Audit Log
              </Link>
            )}
          </div>
        </div>

        {activeTab === "records" && (
          <BillingRecordsPanel
            records={billingRecords}
            generatedAtIso={new Date().toISOString()}
            canReconcile={canReconcile}
          />
        )}

        {activeTab === "commissions" && (() => {
          const eligibleTotal = Number(
            allCommissionEntries
              .filter((c) => c.status === "ELIGIBLE")
              .reduce((s, c) => s + Number(c.amount || 0), 0)
              .toFixed(2)
          );
          const paidTotal = Number(
            allCommissionEntries
              .filter((c) => c.status === "PAID")
              .reduce((s, c) => s + Number(c.amount || 0), 0)
              .toFixed(2)
          );
          const lockedTotal = Number(
            allCommissionEntries
              .filter((c) => c.status === "LOCKED_PENDING_PAYMENT")
              .reduce((s, c) => s + Number(c.amount || 0), 0)
              .toFixed(2)
          );

          const repSummaryMap = new Map<
            string,
            {
              userId: string;
              name: string;
              eligible: number;
              locked: number;
              paid: number;
              count: number;
            }
          >();
          for (const ce of allCommissionEntries) {
            const cur = repSummaryMap.get(ce.userId) || {
              userId: ce.userId,
              name: userMap.get(ce.userId) || ce.userId,
              eligible: 0,
              locked: 0,
              paid: 0,
              count: 0,
            };
            cur.count += 1;
            if (ce.status === "ELIGIBLE") cur.eligible += Number(ce.amount || 0);
            else if (ce.status === "PAID") cur.paid += Number(ce.amount || 0);
            else cur.locked += Number(ce.amount || 0);
            repSummaryMap.set(ce.userId, cur);
          }
          const repSummaries = Array.from(repSummaryMap.values()).sort(
            (a, b) => b.eligible + b.paid - (a.eligible + a.paid)
          );

          return (
          <div className="space-y-6">
            {/* Header & Quick Link to Split Rules */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#0a6c7a]" />
                  Sales Payouts &amp; Commissions
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shared-shift split tracking across Lead Owner, Converter, and Assistant. Splits automatically unlock once Final Payment is verified.
                </p>
              </div>
              {hasPermission(user, "admin:manage") && (
                <Link
                  href="/admin?tab=commissions"
                  className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 transition"
                >
                  Configure Split % Rules &rarr;
                </Link>
              )}
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-teal-200 rounded-xl p-4 shadow-xs">
                <div className="text-xs font-medium text-slate-500">
                  Ready to Pay (Eligible)
                </div>
                <div className="text-2xl font-bold text-[#0a6c7a] mt-1">
                  {formatCurrency(eligibleTotal)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {eligibleSplitsCount} split(s) unlocked
                </div>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-xs">
                <div className="text-xs font-medium text-slate-500">
                  Total Paid Out
                </div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">
                  {formatCurrency(paidTotal)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {allCommissionEntries.filter((c) => c.status === "PAID").length} paid split(s)
                </div>
              </div>
              <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-xs">
                <div className="text-xs font-medium text-slate-500">
                  Locked (Pending Payment)
                </div>
                <div className="text-2xl font-bold text-amber-700 mt-1">
                  {formatCurrency(lockedTotal)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Unlocks on final job payment
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <div className="text-xs font-medium text-slate-500">
                  Sales Reps with Splits
                </div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {repSummaries.length}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {allCommissionEntries.length} total entries
                </div>
              </div>
            </div>

            {/* Per-Rep Payout Summary */}
            {repSummaries.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
                <div className="text-sm font-bold text-slate-900">
                  Per-Rep Payout Summary
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {repSummaries.map((rep) => (
                    <div
                      key={rep.userId}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-900">
                          {rep.name}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {rep.count} split{rep.count === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-slate-200/80">
                        <div>
                          <div className="text-[10px] uppercase text-slate-400 font-semibold">
                            Eligible
                          </div>
                          <div className="font-bold text-[#0a6c7a]">
                            {formatCurrency(rep.eligible)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase text-slate-400 font-semibold">
                            Locked
                          </div>
                          <div className="font-bold text-amber-700">
                            {formatCurrency(rep.locked)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase text-slate-400 font-semibold">
                            Paid
                          </div>
                          <div className="font-bold text-emerald-700">
                            {formatCurrency(rep.paid)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sales Commission Split Ledger (Rule-Gated) */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-900">
                  Sales Commission Split Ledger (Rule-Gated)
                </div>
                <span className="text-xs text-slate-500">
                  Unlocks when Final Payment Checked / Fully Paid
                </span>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {allCommissionEntries.map((ce) => (
                  <div key={ce.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                          {ce.id}
                        </span>
                        <span className="ml-2 font-mono text-xs text-slate-500">
                          {ce.jobId}
                        </span>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5">
                          {userMap.get(ce.userId) || ce.userId} ({ce.role} •{" "}
                          {ce.sharePct}%)
                        </div>
                      </div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCurrency(ce.amount)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          ce.status === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : ce.status === "ELIGIBLE"
                              ? "bg-teal-100 text-teal-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {ce.status.replaceAll("_", " ")}
                      </span>
                      {canManageCommissions && ce.status === "ELIGIBLE" && (
                        <form action={markCommissionEntryPaidAction}>
                          <input type="hidden" name="entryId" value={ce.id} />
                          <button
                            type="submit"
                            className="px-3 py-1 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                          >
                            Pay Split
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                ))}
                {allCommissionEntries.length === 0 && (
                  <div className="p-6 text-center text-sm text-slate-400">
                    No automated commission splits yet.
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Job / Lead</th>
                      <th className="px-4 py-3">Rep &amp; Role Split</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allCommissionEntries.map((ce) => (
                      <tr key={ce.id}>
                        <td className="px-4 py-3 font-mono text-xs text-[#0a6c7a]">
                          {ce.id}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          <Link
                            href={`/jobs/${ce.jobId}`}
                            className="text-[#0a6c7a] hover:underline font-semibold"
                          >
                            {ce.jobId}
                          </Link>{" "}
                          <span className="text-slate-400">({ce.leadId})</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {userMap.get(ce.userId) || ce.userId}
                          </div>
                          <div className="text-xs text-slate-500">
                            {ce.role} ({ce.sharePct}%)
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {formatCurrency(ce.amount)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              ce.status === "PAID"
                                ? "bg-emerald-100 text-emerald-800"
                                : ce.status === "ELIGIBLE"
                                  ? "bg-teal-100 text-teal-800"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {ce.status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {canManageCommissions && ce.status === "ELIGIBLE" ? (
                            <form action={markCommissionEntryPaidAction}>
                              <input type="hidden" name="entryId" value={ce.id} />
                              <button
                                type="submit"
                                className="px-3 py-1 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                              >
                                Pay Split
                              </button>
                            </form>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {ce.status === "PAID" ? "Paid" : "Locked"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {allCommissionEntries.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-6 text-center text-slate-400"
                        >
                          No automated commission splits yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Sales Commissions Queue */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
                Sales Commissions Queue
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {pendingCommissionJobs.map((j) => {
                  const lead = leadMap.get(j.leadId);
                  const repId = lead?.convertedById || lead?.leadOwnerId;
                  return (
                    <div key={j.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/jobs/${j.id}`}
                            className="font-mono text-xs font-bold text-[#0a6c7a] hover:underline"
                          >
                            {j.id}
                          </Link>
                          <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                            ({j.leadId})
                          </span>
                          <div className="text-sm font-semibold text-slate-900 mt-0.5">
                            {repId ? userMap.get(repId) : "—"}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-slate-900">
                            {formatCurrency(j.commissionAmount)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            of {formatCurrency(j.totalAmount)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {j.paymentStatus.replaceAll("_", " ")}
                        </span>
                        {canManageCommissions && (
                          <form action={markCommissionPaidAction}>
                            <input type="hidden" name="jobId" value={j.id} />
                            <button
                              type="submit"
                              className="px-3 py-1 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  );
                })}
                {pendingCommissionJobs.length === 0 && (
                  <div className="p-6 text-center text-sm text-slate-400">
                    No pending commissions.
                  </div>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Job / Lead</th>
                      <th className="px-4 py-3">Converted By</th>
                      <th className="px-4 py-3">Job Total</th>
                      <th className="px-4 py-3">Job Payment Status</th>
                      <th className="px-4 py-3">Commission</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingCommissionJobs.map((j) => {
                      const lead = leadMap.get(j.leadId);
                      const repId = lead?.convertedById || lead?.leadOwnerId;
                      return (
                        <tr key={j.id}>
                          <td className="px-4 py-3 font-mono text-xs">
                            <Link
                              href={`/jobs/${j.id}`}
                              className="text-[#0a6c7a] font-semibold hover:underline"
                            >
                              {j.id}
                            </Link>{" "}
                            <span className="text-slate-400">({j.leadId})</span>
                          </td>
                          <td className="px-4 py-3 text-slate-800">
                            {repId ? userMap.get(repId) : "—"}
                          </td>
                          <td className="px-4 py-3">
                            {formatCurrency(j.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            {j.paymentStatus.replaceAll("_", " ")}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            {formatCurrency(j.commissionAmount)}
                          </td>
                          <td className="px-4 py-3">
                            {canManageCommissions && (
                              <form action={markCommissionPaidAction}>
                                <input type="hidden" name="jobId" value={j.id} />
                                <button
                                  type="submit"
                                  className="px-3 py-1 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                              </form>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {pendingCommissionJobs.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-6 text-center text-slate-400"
                        >
                          No pending commissions.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          );
        })()}

        {activeTab === "finance" && (
        <>
        {/* Account Balance Breakdown: Square vs Hand Cash */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-indigo-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-indigo-700">
              Money in Square (Online / QR)
            </div>
            <div className="text-2xl font-bold text-indigo-800 mt-1">
              {formatCurrency(squareOnlineTotal)}{" "}
              <span className="text-xs font-bold text-indigo-500">AUD</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Adv: {formatCurrency(squareDepositTotal)} &bull; Bal:{" "}
              {formatCurrency(squareBalanceTotal)}
            </div>
          </div>

          <div className="bg-white border border-amber-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-amber-800">
              Hand Cash Received (Verified)
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1">
              {formatCurrency(handCashVerifiedTotal)}{" "}
              <span className="text-xs font-bold text-amber-500">AUD</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Total Hand Cash (incl. pending):{" "}
              {formatCurrency(handCashGrandTotal)}
            </div>
          </div>

          <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-rose-700">
              Hand Cash Held by Cleaners
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-1">
              {formatCurrency(cashHeldTotal)}{" "}
              <span className="text-xs font-bold text-rose-500">AUD</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {pendingHandovers.length} handover(s) awaiting verification
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-semibold text-emerald-700">
              Total Verified Revenue (Square + Cash)
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              {formatCurrency(verifiedTotal)}{" "}
              <span className="text-xs font-bold text-emerald-600">AUD</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {allPayments.length} immutable ledger entries
            </div>
          </div>
        </div>

        {/* Pending Cash Handovers */}
        {pendingHandovers.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Daily Cash Handover Reconciliation Queue
            </div>
            <div className="space-y-2.5">
              {pendingHandovers.map((p) => {
                const job = p.jobId ? jobMap.get(p.jobId) : null;
                const cleaner = job?.cleanerId
                  ? cleanerMap.get(job.cleanerId)
                  : null;
                const lead = p.leadId ? leadMap.get(p.leadId) : null;
                const cleanerComm = job?.cleanerPayoutAmount || 0;
                const netReturnToCo = Math.max(
                  0,
                  Number((p.amount - cleanerComm).toFixed(2))
                );
                return (
                  <div
                    key={p.id}
                    className="bg-white border border-rose-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-slate-900">
                        <span className="font-mono text-indigo-700 mr-2">
                          {p.id}
                        </span>
                        {formatCurrency(p.amount)} Hand Cash collected by{" "}
                        {cleaner?.name || "Assigned Cleaner"}
                      </div>
                      <div className="text-xs text-slate-600">
                        Job {p.jobId} ({lead?.customerName}) • Logged{" "}
                        {formatDateTime(p.recordedAt)} by{" "}
                        {userMap.get(p.recordedById)}
                      </div>
                      {cleanerComm > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] pt-0.5">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                            Cleaner Commission: {formatCurrency(cleanerComm)}
                          </span>
                          {netReturnToCo > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                              Remaining to Receive from Cleaner:{" "}
                              {formatCurrency(netReturnToCo)}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              Within Cleaner Commission (Top-up:{" "}
                              {formatCurrency(Math.max(0, cleanerComm - p.amount))})
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {canReconcile && (
                      <form
                        action={verifyCashHandoverAction}
                        className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-2"
                      >
                        <input type="hidden" name="paymentId" value={p.id} />
                        <input
                          name="handoverNote"
                          placeholder="Cash / PayID ref note"
                          className="w-full sm:w-48 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {netReturnToCo > 0
                            ? `Confirm Received ${formatCurrency(netReturnToCo)}`
                            : "Confirm Handover Settled"}
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Record Payment & Append-Only Adjustment Forms */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {canRecord && (
            <form
              action={recordPaymentAction}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Record New Payment
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Log a verified Square, bank transfer, or cash payment
                    directly into the locked payment ledger.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Job *
                    </label>
                    <select
                      name="jobId"
                      required
                      defaultValue=""
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    >
                      <option value="" disabled>
                        {allJobs.length === 0
                          ? "No jobs available yet"
                          : "Select a job..."}
                      </option>
                      {allJobs.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.id} — {leadMap.get(j.leadId)?.customerName} (
                          {formatCurrency(j.totalAmount)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Payment Type
                    </label>
                    <select
                      name="kind"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    >
                      <option value="BALANCE">Job Balance</option>
                      <option value="DEPOSIT">Advance Deposit</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Payment Method
                    </label>
                    <select
                      name="method"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    >
                      <option value="ONLINE">Square (Online / Card)</option>
                      <option value="BANK_TRANSFER">
                        Bank Transfer (Verified)
                      </option>
                      <option value="CASH_TO_COMPANY">
                        Cash Paid to Company
                      </option>
                      <option value="CASH_TO_CLEANER">
                        Cash Paid to Cleaner (Remittance Pending)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Amount (AUD) *
                    </label>
                    <input
                      name="amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="0.00"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Reference
                    </label>
                    <input
                      name="reference"
                      placeholder="SQUARE-ID / RECEIPT #"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Notes
                    </label>
                    <input
                      name="notes"
                      placeholder="Optional notes"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    />
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="submit"
                  disabled={allJobs.length === 0}
                  className="px-4 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer transition"
                >
                  Record Locked Payment
                </button>
              </div>
            </form>
          )}

          {canAdjust && (
            <form
              action={recordPaymentAdjustmentAction}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Log Payment Adjustment
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Original payment records stay locked. Log a signed positive
                    or negative adjustment entry instead.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Original Payment *
                    </label>
                    <select
                      name="adjustsPaymentId"
                      required
                      defaultValue=""
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    >
                      <option value="" disabled>
                        {allPayments.length === 0
                          ? "No payments recorded yet"
                          : "Select an original payment..."}
                      </option>
                      {allPayments.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id} ({p.jobId || p.leadId} —{" "}
                          {formatCurrency(p.amount)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Adjustment Amount (AUD) *
                    </label>
                    <input
                      name="amount"
                      type="number"
                      step="0.01"
                      required
                      placeholder="-20.00 or +20.00"
                      className="w-full h-10 px-3 text-sm border border-slate-300 rounded-xl bg-white text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Audit Reason *
                    </label>
                    <textarea
                      name="reason"
                      rows={3}
                      required
                      placeholder="Discount applied, refund issued, or duplicate fee correction..."
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 resize-y"
                    />
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="submit"
                  disabled={allPayments.length === 0}
                  className="px-4 py-2.5 bg-[#07222b] hover:bg-[#0e3642] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer transition"
                >
                  Post Audited Adjustment
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Stripe Invoices: Import & Send to Clients */}
        <StripeInvoicesPanel />

        {/* Pending Refund Requests Banner (Admin/Developer Approve with Double Confirmation) */}
        {pendingRefundReqs.length > 0 && (canRequestRefund || canApproveRefund) && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
            <div className="text-sm font-bold text-amber-950">
              Pending Payment Refund Approvals ({pendingRefundReqs.length})
            </div>
            <div className="space-y-2.5">
              {pendingRefundReqs.map((r) => (
                <div
                  key={r.id}
                  className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      <span className="font-mono text-amber-800 mr-2">{r.id}</span>
                      A${r.amount.toFixed(2)} Refund ({r.paymentKind} •{" "}
                      {r.paymentMethod.replaceAll("_", " ")})
                      {r.jobId ? ` • Job ${r.jobId}` : r.leadId ? ` • Lead ${r.leadId}` : ""}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Payment <span className="font-mono">{r.paymentId}</span> • Requested by{" "}
                      <strong>{userMap.get(r.requestedById) || r.requestedById}</strong> • “
                      {r.reason}”
                    </div>
                  </div>
                  {canApproveRefund ? (
                    <ReviewRefundRequestButtons
                      requestId={r.id}
                      paymentId={r.paymentId}
                      amount={r.amount}
                      reason={r.reason}
                      requestedByName={userMap.get(r.requestedById) || "Staff"}
                      isOnlinePayment={r.paymentMethod === "ONLINE"}
                    />
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold">
                      Awaiting Admin / Developer Approval
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Locked Payment Ledger */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-500" />
              Payment Ledger (Locked Records)
            </h2>
          </div>

          {/* Mobile Payment Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {paginatedPayments.map((p) => (
              <div key={p.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-indigo-700">
                      {p.id}
                    </span>
                    {p.jobId && (
                      <Link
                        href={`/jobs/${p.jobId}`}
                        className="ml-2 font-mono text-xs text-slate-500 underline"
                      >
                        {p.jobId}
                      </Link>
                    )}
                    <div className="text-xs text-slate-600 mt-0.5">
                      {p.kind} • {p.method.replaceAll("_", " ")}
                      {p.reference ? ` • ${p.reference}` : ""}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-bold ${
                      p.amount < 0 ? "text-rose-600" : "text-slate-900"
                    }`}
                  >
                    {formatCurrency(p.amount)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      PAYMENT_STATUS_COLORS[p.status] || ""
                    }`}
                  >
                    {p.status.replaceAll("_", " ")}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {userMap.get(p.recordedById)} • {formatDateTime(p.recordedAt)}
                  </span>
                </div>
                {canManagePayments && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-start justify-between gap-2">
                    <details
                      key={`m-pay-${p.id}-${p.amount}-${p.kind}-${p.method}-${p.status}-${p.reference}`}
                      className="flex-1 min-w-[200px]"
                    >
                      <summary className="text-xs font-semibold text-[#0a6c7a] cursor-pointer select-none">
                        Edit Payment
                      </summary>
                      <form
                        action={updatePaymentAction}
                        className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                      >
                        <input type="hidden" name="paymentId" value={p.id} />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            name="amount"
                            type="number"
                            step="0.01"
                            required
                            defaultValue={p.amount}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          />
                          <select
                            name="kind"
                            defaultValue={p.kind}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="DEPOSIT">DEPOSIT</option>
                            <option value="BALANCE">BALANCE</option>
                            <option value="ADJUSTMENT">ADJUSTMENT</option>
                          </select>
                          <select
                            name="method"
                            defaultValue={p.method}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="ONLINE">ONLINE</option>
                            <option value="BANK_TRANSFER">BANK TRANSFER</option>
                            <option value="CASH_TO_COMPANY">
                              CASH TO COMPANY
                            </option>
                            <option value="CASH_TO_CLEANER">
                              CASH TO CLEANER
                            </option>
                          </select>
                          <select
                            name="status"
                            defaultValue={p.status}
                            className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                          >
                            <option value="VERIFIED">VERIFIED</option>
                            <option value="CASH_HELD_BY_CLEANER">
                              CASH HELD
                            </option>
                            <option value="REMITTANCE_PENDING">
                              REMITTANCE PENDING
                            </option>
                            <option value="REMITTED">REMITTED</option>
                          </select>
                        </div>
                        <input
                          name="reference"
                          defaultValue={p.reference || ""}
                          placeholder="Reference"
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        />
                        <input
                          name="notes"
                          defaultValue={p.notes || ""}
                          placeholder="Notes"
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        />
                        <button
                          type="submit"
                          className="w-full py-1.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                        >
                          Save Payment
                        </button>
                      </form>
                    </details>
                    {p.amount > 0 &&
                      p.kind !== "REFUND" &&
                      (canRequestRefund || canApproveRefund) && (() => {
                        const reqs = allRefundReqs.filter((r) => r.paymentId === p.id);
                        const hasPending = reqs.some((r) => r.status === "PENDING");
                        const refunded = reqs
                          .filter((r) => r.status === "APPROVED")
                          .reduce((s, r) => s + Number(r.amount || 0), 0);
                        const maxRef = Number(Math.max(0, p.amount - refunded).toFixed(2));
                        return (
                          <RefundPaymentButton
                            paymentId={p.id}
                            maxRefundAmount={maxRef}
                            kindLabel={p.kind}
                            methodLabel={p.method.replaceAll("_", " ")}
                            isOnlinePayment={p.method === "ONLINE"}
                            canDirectApprove={canApproveRefund}
                            disabledReason={
                              hasPending
                                ? "Refund Pending"
                                : maxRef <= 0
                                  ? "Refunded"
                                  : null
                            }
                            compact
                          />
                        );
                      })()}
                    <DeletePaymentButton
                      paymentId={p.id}
                      amountFormatted={formatCurrency(p.amount)}
                      kindLabel={p.kind}
                      methodLabel={p.method.replaceAll("_", " ")}
                      variant="mobile"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Payment Table (md and up) */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Payment ID</th>
                <th className="px-4 py-3">Job / Lead</th>
                <th className="px-4 py-3">Kind & Method</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Recorded By & Timestamp</th>
                <th className="px-4 py-3">Handover Verified</th>
                {canManagePayments && <th className="px-4 py-3">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedPayments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                    {p.id}
                    {p.adjustsPaymentId && (
                      <div className="text-[10px] text-slate-500">
                        Adj → {p.adjustsPaymentId}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {p.jobId ? (
                      <Link
                        href={`/jobs/${p.jobId}`}
                        className="text-indigo-600 hover:underline"
                      >
                        {p.jobId}
                      </Link>
                    ) : (
                      "—"
                    )}
                    <div className="text-slate-400">{p.leadId}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{p.kind}</div>
                    <div className="text-xs text-slate-500">
                      {p.method.replaceAll("_", " ")}
                      {p.reference ? ` • ${p.reference}` : ""}
                    </div>
                  </td>
                  <td
                    className={`px-4 py-3 font-bold ${
                      p.amount < 0 ? "text-rose-600" : "text-slate-900"
                    }`}
                  >
                    {formatCurrency(p.amount)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        PAYMENT_STATUS_COLORS[p.status] || ""
                      }`}
                    >
                      {p.status.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div className="font-medium">
                      {userMap.get(p.recordedById) || p.recordedById}
                    </div>
                    <div className="text-slate-400">
                      {formatDateTime(p.recordedAt)}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {p.handoverVerifiedAt ? (
                      <>
                        <div className="font-medium text-emerald-700">
                          {p.handoverVerifiedById
                            ? userMap.get(p.handoverVerifiedById)
                            : "Verified"}
                        </div>
                        <div className="text-slate-400">
                          {formatDateTime(p.handoverVerifiedAt)}
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  {canManagePayments && (
                    <td className="px-4 py-3 text-xs space-y-1.5">
                      <div className="flex items-center gap-2">
                        <details
                          key={`d-pay-${p.id}-${p.amount}-${p.kind}-${p.method}-${p.status}-${p.reference}`}
                        >
                          <summary className="text-xs font-semibold text-[#0a6c7a] hover:underline cursor-pointer select-none">
                            Edit
                          </summary>
                          <form
                            action={updatePaymentAction}
                            className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 min-w-[230px]"
                          >
                            <input type="hidden" name="paymentId" value={p.id} />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                name="amount"
                                type="number"
                                step="0.01"
                                required
                                defaultValue={p.amount}
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                              <select
                                name="kind"
                                defaultValue={p.kind}
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="DEPOSIT">DEPOSIT</option>
                                <option value="BALANCE">BALANCE</option>
                                <option value="ADJUSTMENT">ADJUSTMENT</option>
                              </select>
                              <select
                                name="method"
                                defaultValue={p.method}
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="ONLINE">ONLINE</option>
                                <option value="BANK_TRANSFER">
                                  BANK TRANSFER
                                </option>
                                <option value="CASH_TO_COMPANY">
                                  CASH TO COMPANY
                                </option>
                                <option value="CASH_TO_CLEANER">
                                  CASH TO CLEANER
                                </option>
                              </select>
                              <select
                                name="status"
                                defaultValue={p.status}
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="VERIFIED">VERIFIED</option>
                                <option value="CASH_HELD_BY_CLEANER">
                                  CASH HELD
                                </option>
                                <option value="REMITTANCE_PENDING">
                                  REMITTANCE PENDING
                                </option>
                                <option value="REMITTED">REMITTED</option>
                              </select>
                            </div>
                            <input
                              name="reference"
                              defaultValue={p.reference || ""}
                              placeholder="Reference"
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                            <input
                              name="notes"
                              defaultValue={p.notes || ""}
                              placeholder="Notes"
                              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            />
                            <button
                              type="submit"
                              className="w-full py-1 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded cursor-pointer"
                            >
                              Save
                            </button>
                          </form>
                        </details>
                        {p.amount > 0 &&
                          p.kind !== "REFUND" &&
                          (canRequestRefund || canApproveRefund) && (() => {
                            const reqs = allRefundReqs.filter((r) => r.paymentId === p.id);
                            const hasPending = reqs.some((r) => r.status === "PENDING");
                            const refunded = reqs
                              .filter((r) => r.status === "APPROVED")
                              .reduce((s, r) => s + Number(r.amount || 0), 0);
                            const maxRef = Number(Math.max(0, p.amount - refunded).toFixed(2));
                            return (
                              <RefundPaymentButton
                                paymentId={p.id}
                                maxRefundAmount={maxRef}
                                kindLabel={p.kind}
                                methodLabel={p.method.replaceAll("_", " ")}
                                isOnlinePayment={p.method === "ONLINE"}
                                canDirectApprove={canApproveRefund}
                                disabledReason={
                                  hasPending
                                    ? "Refund Pending"
                                    : maxRef <= 0
                                      ? "Refunded"
                                      : null
                                }
                              />
                            );
                          })()}
                        <DeletePaymentButton
                          paymentId={p.id}
                          amountFormatted={formatCurrency(p.amount)}
                          kindLabel={p.kind}
                          methodLabel={p.method.replaceAll("_", " ")}
                          variant="desktop"
                        />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <PillPagination
            currentPage={currentPaymentPage}
            totalPages={totalPaymentPages}
            totalItems={allPayments.length}
            pageSize={PAYMENTS_PAGE_SIZE}
            makeHref={(p) => (p > 1 ? `/finance?page=${p}` : "/finance")}
          />
        </div>
        </>
        )}

        {/* Immutable Audit Trail (Terminal Page Style — Dedicated Finance Tab) */}
        {activeTab === "audit" && canViewAudit && (
        <div className="bg-[#07222b] text-slate-100 border border-[#123d4a] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#123d4a] bg-[#051920] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400/90" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#f5b841]" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/90" />
              </span>
              <ShieldCheck className="w-4 h-4 text-[#f5b841]" />
              <h2 className="text-xs sm:text-sm font-mono font-bold text-white">
                squeaky-crm://audit-trail{" "}
                <span className="text-[#9ed6e0]/75 font-normal">
                  ({recentAudits.length} immutable events)
                </span>
              </h2>
            </div>
            {isDeveloper && recentAudits.length > 0 && (
              <ConfirmDeleteFormButton
                action={clearAllAuditLogsAction}
                title="Clear All Audit Trail Logs?"
                description={`This will permanently erase all ${recentAudits.length} audit log records from the database. This action cannot be undone.`}
                confirmLabel="Yes, Clear All Logs"
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Clear All Audit Logs
              </ConfirmDeleteFormButton>
            )}
          </div>

          {/* Mobile Audit Cards (< md) */}
          <div className="md:hidden divide-y divide-[#123d4a]">
            {recentAudits.map((a) => (
              <div key={a.id} className="p-4 space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#f5b841] truncate">
                    {a.action}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] text-[#9ed6e0]/70">
                      {a.id}
                    </span>
                    {isDeveloper && (
                      <ConfirmDeleteFormButton
                        action={deleteAuditLogAction}
                        hiddenFields={{ auditId: a.id }}
                        title={`Delete Audit Log ${a.id}?`}
                        description={`Remove audit entry ${a.id} (${a.action} on ${a.entityType}:${a.entityId})?`}
                        confirmLabel="Delete Log"
                        buttonTitle="Delete audit log"
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </ConfirmDeleteFormButton>
                    )}
                  </div>
                </div>
                <div className="text-slate-200">
                  {userMap.get(a.actorId) || a.actorId} •{" "}
                  <span className="text-emerald-300">
                    {a.entityType}:{a.entityId}
                  </span>
                </div>
                <div className="text-[11px] text-[#9ed6e0]/60">
                  {formatDateTime(a.createdAt)}
                </div>
                <div className="text-[11px] text-slate-300 break-all bg-[#051920] border border-[#123d4a] p-2 rounded-lg">
                  {a.details}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Terminal Audit Table (table-fixed prevents horizontal overflow/clipping) */}
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full table-fixed text-xs text-left font-mono">
              <thead className="bg-[#051920]/80 border-b border-[#123d4a] uppercase text-[#9ed6e0]/70 text-[11px]">
                <tr>
                  <th className="px-3 py-2.5 w-[13%]">Audit ID</th>
                  <th className="px-3 py-2.5 w-[15%]">Timestamp</th>
                  <th className="px-3 py-2.5 w-[11%]">User</th>
                  <th className="px-3 py-2.5 w-[18%]">Action</th>
                  <th className="px-3 py-2.5 w-[16%]">Record</th>
                  <th className="px-3 py-2.5">Payload</th>
                  {isDeveloper && <th className="px-2 py-2.5 w-10"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#123d4a]/70">
                {recentAudits.map((a) => (
                  <tr
                    key={a.id}
                    className="hover:bg-[#0e3642]/50 transition-colors"
                  >
                    <td
                      className="px-3 py-2.5 text-[#9ed6e0]/75 truncate"
                      title={a.id}
                    >
                      {a.id}
                    </td>
                    <td
                      className="px-3 py-2.5 text-slate-400 truncate"
                      title={formatDateTime(a.createdAt)}
                    >
                      {formatDateTime(a.createdAt)}
                    </td>
                    <td
                      className="px-3 py-2.5 font-sans font-semibold text-white truncate"
                      title={userMap.get(a.actorId) || a.actorId}
                    >
                      {userMap.get(a.actorId) || a.actorId}
                    </td>
                    <td
                      className="px-3 py-2.5 font-bold text-[#f5b841] truncate"
                      title={a.action}
                    >
                      {a.action}
                    </td>
                    <td
                      className="px-3 py-2.5 text-emerald-300 truncate"
                      title={`${a.entityType}:${a.entityId}`}
                    >
                      {a.entityType}:{a.entityId}
                    </td>
                    <td
                      className="px-3 py-2.5 text-slate-300 truncate"
                      title={a.details || ""}
                    >
                      {a.details}
                    </td>
                    {isDeveloper && (
                      <td className="px-2 py-2.5 text-right">
                        <ConfirmDeleteFormButton
                          action={deleteAuditLogAction}
                          hiddenFields={{ auditId: a.id }}
                          title={`Delete Audit Log ${a.id}?`}
                          description={`Remove audit entry ${a.id} (${a.action} on ${a.entityType}:${a.entityId})?`}
                          confirmLabel="Delete Log"
                          buttonTitle="Delete audit log"
                          className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </ConfirmDeleteFormButton>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </div>
    </AppShell>
  );
}
