import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  commissionEntries,
  deletionRequests,
  jobDispatchRequests,
  jobs,
  leads,
  payments,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { ResetPasswordButton } from "@/components/ResetPasswordButton";
import {
  markCommissionEntryPaidAction,
  markCommissionPaidAction,
} from "@/actions/finance";
import {
  requestDeletionAction,
  reviewDeletionRequestAction,
} from "@/actions/deletions";
import { formatCurrency, isOverdue } from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import { getLeadSourceBadgeClass } from "@/lib/lead-sources";
import { formatBytes, getStorageUsage } from "@/lib/storage";
import {
  TrendingUp,
  Clock,
  Briefcase,
  DollarSign,
  AlertTriangle,
  Award,
  Database as DatabaseIcon,
  HardDrive,
  KeyRound,
  Bell,
} from "lucide-react";

export default async function DashboardPage() {
  const user = await requirePagePermission("dashboard:management");
  const canManageCommissions = hasPermission(user, "commissions:manage");
  const canDirectDelete = hasPermission(user, "records:delete");
  const canRequestDeleteAll = hasPermission(user, "delete:request_all");
  const canResetPasswords = hasPermission(user, "users:reset_password");
  const isDeveloper = user.groups.includes("DEVELOPER");
  const isOwner = user.groups.includes("OWNER") || isDeveloper;
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [
    allLeads,
    allJobs,
    allPayments,
    allUsers,
    allUserGroups,
    pendingDispatchReqs,
    allCommissionEntries,
    pendingDeleteReqs,
    storageUsage,
  ] = await Promise.all([
    db.select().from(leads).orderBy(desc(leads.updatedAt)),
    db.select().from(jobs).orderBy(desc(jobs.updatedAt)),
    db.select().from(payments),
    db.select().from(users),
    db.select().from(userGroups),
    db
      .select()
      .from(jobDispatchRequests)
      .where(eq(jobDispatchRequests.status, "PENDING"))
      .orderBy(desc(jobDispatchRequests.createdAt)),
    db
      .select()
      .from(commissionEntries)
      .orderBy(desc(commissionEntries.createdAt)),
    db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.status, "PENDING"))
      .orderBy(desc(deletionRequests.createdAt)),
    getStorageUsage(db),
  ]);

  const d1Pct = Math.min(
    100,
    (storageUsage.d1.sizeBytes / storageUsage.d1.quotaBytes) * 100
  );
  const r2Pct = Math.min(
    100,
    (storageUsage.r2.totalBytes / storageUsage.r2.quotaBytes) * 100
  );

  const visibleDeleteReqs = canDirectDelete
    ? pendingDeleteReqs
    : pendingDeleteReqs.filter((r) => r.entityType === "LEAD");

  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const userRolesMap = new Map<string, string[]>();
  for (const ug of allUserGroups) {
    const list = userRolesMap.get(ug.userId) || [];
    list.push(ug.groupId);
    userRolesMap.set(ug.userId, list);
  }
  const resettableUsers = allUsers.filter((u) => {
    const roles = userRolesMap.get(u.id) || [];
    if (!isDeveloper && roles.includes("DEVELOPER")) return false;
    if (!isOwner && roles.includes("OWNER")) return false;
    return true;
  });
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));

  // Live KPIs
  const bookedLeads = allLeads.filter((l) => l.status === "BOOKED");
  const conversionRate =
    allLeads.length > 0
      ? Math.round((bookedLeads.length / allLeads.length) * 100)
      : 0;

  const overdueFollowUps = allLeads.filter(
    (l) =>
      l.status !== "BOOKED" &&
      l.status !== "LOST" &&
      isOverdue(l.nextFollowUpAt)
  );

  const pendingDeposits = allLeads.filter(
    (l) =>
      l.status === "DEPOSIT_PENDING" || l.depositStatus === "SUBMITTED"
  );

  const unassignedJobs = allJobs.filter(
    (j) => !j.cleanerId && j.status !== "JOB_CLOSED"
  );

  const cashHeldPayments = allPayments.filter(
    (p) =>
      p.status === "CASH_HELD_BY_CLEANER" || p.status === "REMITTANCE_PENDING"
  );
  const cashHeldAmount = cashHeldPayments.reduce((sum, p) => sum + p.amount, 0);

  const pendingCommissionJobs = allJobs.filter(
    (j) => !j.commissionPaid && j.commissionAmount > 0
  );
  const pendingCommissionsTotal = pendingCommissionJobs.reduce(
    (sum, j) => sum + j.commissionAmount,
    0
  );

  // Leads by Source breakdown
  const sourceStatsMap = new Map<string, { total: number; booked: number }>();
  for (const l of allLeads) {
    const src = l.leadSource || "Sales Team";
    const cur = sourceStatsMap.get(src) || { total: 0, booked: 0 };
    cur.total++;
    if (l.status === "BOOKED") cur.booked++;
    sourceStatsMap.set(src, cur);
  }
  const sourceStats = Array.from(sourceStatsMap.entries()).sort(
    (a, b) => b[1].total - a[1].total
  );

  return (
    <AppShell user={user} activePath="/dashboard">
      <div className="space-y-6">
        <div className="rounded-2xl overflow-hidden bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a6c7a] text-white border border-[#124857] shadow-sm">
          <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#f5b841]" />
          <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Squeaky Kleaners"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain shrink-0 bg-[#07222b]/40 p-1"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b841]/15 border border-[#f5b841]/40 text-[#f5b841] text-[11px] font-bold uppercase tracking-wide mb-1">
                  Squeaky Kleaners Operations
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                  Management Dashboard
                </h1>
                <p className="text-xs sm:text-sm text-[#cdeaf0]/85 mt-0.5">
                  Live D1 operational metrics: sales conversions, overdue
                  follow-ups, unassigned jobs, pending deposits, cleaner-held
                  cash, and commissions.
                </p>
              </div>
            </div>
            <Link
              href="/notifications"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold shrink-0 transition"
            >
              <Bell className="w-4 h-4 text-[#f5b841]" />
              Alerts
            </Link>
          </div>
        </div>

        {/* Pending Deletion Requests (Owner Approves/Deletes; Manager Escalates/Rejects Sales Lead Requests) */}
        {visibleDeleteReqs.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 space-y-3">
            <div className="text-sm font-bold text-rose-900">
              Pending Deletion Requests ({visibleDeleteReqs.length})
            </div>
            <div className="space-y-2.5">
              {visibleDeleteReqs.map((req) => (
                <div
                  key={req.id}
                  className="bg-white border border-rose-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      <span className="font-mono text-rose-700 mr-2">
                        {req.id}
                      </span>
                      [{req.entityType}] {req.entityLabel}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      By {userMap.get(req.requestedById) || req.requestedById} •
                      Reason: “{req.reason}”
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canDirectDelete ? (
                      <form action={reviewDeletionRequestAction}>
                        <input type="hidden" name="requestId" value={req.id} />
                        <input type="hidden" name="decision" value="APPROVE" />
                        <button
                          type="submit"
                          className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded cursor-pointer"
                        >
                          Approve & Delete
                        </button>
                      </form>
                    ) : (
                      <form action={reviewDeletionRequestAction}>
                        <input type="hidden" name="requestId" value={req.id} />
                        <input type="hidden" name="decision" value="ESCALATE" />
                        <button
                          type="submit"
                          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
                        >
                          Forward to Owner
                        </button>
                      </form>
                    )}
                    <form action={reviewDeletionRequestAction}>
                      <input type="hidden" name="requestId" value={req.id} />
                      <input type="hidden" name="decision" value="REJECT" />
                      <button
                        type="submit"
                        className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded cursor-pointer"
                      >
                        Reject
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Manager -> Owner: Request User Deletion */}
        {canRequestDeleteAll && !canDirectDelete && (
          <form
            action={requestDeletionAction}
            className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm space-y-3"
          >
            <input type="hidden" name="entityType" value="USER" />
            <div className="text-sm font-bold text-rose-900">
              Request Owner to Delete a Staff Account
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <select
                name="entityId"
                required
                className="md:col-span-4 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select staff user...</option>
                {allUsers
                  .filter((u) => u.id !== user.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.id} — {u.name} ({u.email})
                    </option>
                  ))}
              </select>
              <input
                name="reason"
                required
                placeholder="Reason for Owner to delete this user..."
                className="md:col-span-6 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="md:col-span-2 px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Request Delete
              </button>
            </div>
          </form>
        )}

        {/* Pending Sales Rep Dispatch Requests Banner */}
        {pendingDispatchReqs.length > 0 && (
          <Link
            href="/jobs"
            className="block p-4 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 transition"
          >
            <div className="text-sm font-bold text-indigo-950">
              {pendingDispatchReqs.length} Pending Sales Rep Dispatch Request(s)
              Waiting for Manager/Owner Action →
            </div>
            <div className="text-xs text-indigo-800 mt-0.5">
              Click to review and send job offers to cleaners on the Job Board.
            </div>
          </Link>
        )}

        {/* 6 Live KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Sales Conversions
              </span>
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                <TrendingUp className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-3">
              {bookedLeads.length} / {allLeads.length}{" "}
              <span className="text-base font-semibold text-emerald-600">
                ({conversionRate}%)
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              Confirmed bookings with verified deposit or exception
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Overdue Follow-Ups
              </span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-amber-700 mt-3">
              {overdueFollowUps.length}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              Open leads past their scheduled follow-up time
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Unassigned Jobs
              </span>
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <Briefcase className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-rose-700 mt-3">
              {unassignedJobs.length}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              Confirmed jobs needing cleaner dispatch
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Pending $100 Deposits
              </span>
              <span className="p-2 rounded-xl bg-orange-50 text-orange-600">
                <DollarSign className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-orange-700 mt-3">
              {pendingDeposits.length}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              Awaiting manager verification to book
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Cash Held by Cleaners
              </span>
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-rose-700 mt-3">
              {formatCurrency(cashHeldAmount)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              {cashHeldPayments.length} unremitted cash collection(s)
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Pending Commissions
              </span>
              <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                <Award className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-indigo-700 mt-3">
              {formatCurrency(pendingCommissionsTotal)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">
              Across {pendingCommissionJobs.length} booked job(s)
            </div>
          </div>
        </div>

        {/* Leads by Source Breakdown */}
        {sourceStats.length > 0 && (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Leads by Source / Marketing Channel
              </h2>
              <Link
                href="/leads"
                className="text-xs font-semibold text-[#0a6c7a] hover:underline"
              >
                Filter Leads →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {sourceStats.map(([src, stats]) => (
                <Link
                  key={src}
                  href={`/leads?source=${encodeURIComponent(src)}`}
                  className="p-3 rounded-xl border border-slate-200 hover:border-[#0a6c7a] bg-slate-50/70 transition block"
                >
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getLeadSourceBadgeClass(
                      src
                    )}`}
                  >
                    {src}
                  </span>
                  <div className="text-lg font-bold text-slate-900 mt-2">
                    {stats.total}{" "}
                    <span className="text-xs font-medium text-slate-500">
                      lead{stats.total === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    {stats.booked} booked
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Cloudflare D1 & R2 Live Storage Usage (Owner & Manager) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* D1 Database Storage */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-indigo-50 text-[#0a6c7a]">
                  <DatabaseIcon className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Cloudflare D1 Database Storage
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    database • {storageUsage.d1.totalRows.toLocaleString()} total
                    records
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-slate-900">
                  {formatBytes(storageUsage.d1.sizeBytes)}
                </div>
                <div className="text-[11px] text-slate-500">
                  of {formatBytes(storageUsage.d1.quotaBytes)} (
                  {d1Pct < 0.01 && storageUsage.d1.sizeBytes > 0
                    ? "<0.01"
                    : d1Pct.toFixed(2)}
                  %)
                </div>
              </div>
            </div>

            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0a6c7a] rounded-full transition-all"
                style={{
                  width: `${Math.max(
                    storageUsage.d1.sizeBytes > 0 ? 1.5 : 0,
                    d1Pct
                  )}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1 text-center text-[11px]">
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.d1.tableCounts.leads}
                </div>
                <div className="text-slate-500">Leads</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.d1.tableCounts.jobs}
                </div>
                <div className="text-slate-500">Jobs</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.d1.tableCounts.payments}
                </div>
                <div className="text-slate-500">Payments</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.d1.tableCounts.auditLogs}
                </div>
                <div className="text-slate-500">Audits</div>
              </div>
            </div>
          </div>

          {/* R2 Photo Bucket Storage */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <HardDrive className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Cloudflare R2 Photo Storage
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {storageUsage.r2.bucketName} • {storageUsage.r2.objectCount}{" "}
                    file(s)
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-slate-900">
                  {formatBytes(storageUsage.r2.totalBytes)}
                </div>
                <div className="text-[11px] text-slate-500">
                  of {formatBytes(storageUsage.r2.quotaBytes)} (
                  {r2Pct < 0.01 && storageUsage.r2.totalBytes > 0
                    ? "<0.01"
                    : r2Pct.toFixed(2)}
                  %)
                </div>
              </div>
            </div>

            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#00d084] rounded-full transition-all"
                style={{
                  width: `${Math.max(
                    storageUsage.r2.totalBytes > 0 ? 1.5 : 0,
                    r2Pct
                  )}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px]">
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.r2.beforePhotos}
                </div>
                <div className="text-slate-500">Before Photos</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.r2.afterPhotos}
                </div>
                <div className="text-slate-500">After Photos</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="font-bold text-slate-900">
                  {storageUsage.r2.objectCount}
                </div>
                <div className="text-slate-500">R2 Objects</div>
              </div>
            </div>
          </div>
        </div>

        {/* Actionable Queues */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Pending Deposits & Overdue Follow-ups */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Action Required: Deposits & Overdue Follow-Ups
            </h2>

            {pendingDeposits.length === 0 && overdueFollowUps.length === 0 ? (
              <p className="text-sm text-slate-400">
                All deposits verified and follow-ups up to date.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pendingDeposits.map((l) => (
                  <Link
                    key={l.id}
                    href={`/leads/${l.id}`}
                    className="block p-3 rounded-lg bg-orange-50 border border-orange-200 hover:bg-orange-100 transition"
                  >
                    <div className="flex justify-between text-xs font-bold text-orange-900">
                      <span>
                        {l.id} — {l.customerName}
                      </span>
                      <span>Verify Deposit ({l.depositReference || "Pending"})</span>
                    </div>
                    <div className="text-xs text-orange-800 mt-0.5">
                      {l.serviceType} • Quote {formatCurrency(l.quotedAmount)}
                    </div>
                  </Link>
                ))}

                {overdueFollowUps.map((l) => (
                  <Link
                    key={l.id}
                    href={`/leads/${l.id}`}
                    className="block p-3 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 transition"
                  >
                    <div className="flex justify-between text-xs font-bold text-amber-900">
                      <span>
                        {l.id} — {l.customerName}
                      </span>
                      <span>Overdue: {formatDateTime(l.nextFollowUpAt)}</span>
                    </div>
                    <div className="text-xs text-amber-800 mt-0.5">
                      Owner: {userMap.get(l.leadOwnerId)} • {l.serviceType}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Unassigned Jobs */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Unassigned Confirmed Jobs
            </h2>
            {unassignedJobs.length === 0 ? (
              <p className="text-sm text-slate-400">
                All confirmed jobs have an assigned cleaner.
              </p>
            ) : (
              <div className="space-y-2.5">
                {unassignedJobs.map((j) => {
                  const lead = leadMap.get(j.leadId);
                  return (
                    <Link
                      key={j.id}
                      href={`/jobs/${j.id}`}
                      className="block p-3 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 transition"
                    >
                      <div className="flex justify-between text-xs font-bold text-rose-900">
                        <span>
                          {j.id} — {lead?.customerName}
                        </span>
                        <span>
                          {j.scheduledDate} {j.scheduledTime || ""}
                        </span>
                      </div>
                      <div className="text-xs text-rose-800 mt-0.5">
                        {j.serviceType} • {j.serviceAddress}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Rule-Based Commission Splits Ledger (Phase 2 Automation) */}
        {allCommissionEntries.length > 0 && (
          <div className="bg-white border border-indigo-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                Automated Commission Splits (Rule-Gated)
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
                      <span className="font-mono text-xs font-bold text-indigo-700">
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
                    <div className="text-sm font-bold text-indigo-700">
                      {formatCurrency(ce.amount)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        ce.status === "PAID"
                          ? "bg-emerald-100 text-emerald-800"
                          : ce.status === "ELIGIBLE"
                            ? "bg-indigo-100 text-indigo-800"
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
                          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
                        >
                          Pay Split
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Job / Lead</th>
                    <th className="px-4 py-3">Rep & Role Split</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allCommissionEntries.map((ce) => (
                    <tr key={ce.id}>
                      <td className="px-4 py-3 font-mono text-xs text-indigo-700">
                        {ce.id}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <Link
                          href={`/jobs/${ce.jobId}`}
                          className="text-indigo-700 hover:underline font-semibold"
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
                      <td className="px-4 py-3 font-bold text-indigo-700">
                        {formatCurrency(ce.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            ce.status === "PAID"
                              ? "bg-emerald-100 text-emerald-800"
                              : ce.status === "ELIGIBLE"
                                ? "bg-indigo-100 text-indigo-800"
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
                              className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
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
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pending Commissions */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
            Sales Commissions Queue
          </div>

          {/* Mobile Commission Cards (< md) */}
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
                        className="font-mono text-xs font-bold text-indigo-700 hover:underline"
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
                      <div className="text-sm font-bold text-indigo-700">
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
                          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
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

          {/* Desktop Commissions Table (md and up) */}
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
                        className="text-indigo-700 font-semibold hover:underline"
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
                    <td className="px-4 py-3 font-bold text-indigo-700">
                      {formatCurrency(j.commissionAmount)}
                    </td>
                    <td className="px-4 py-3">
                      {canManageCommissions && (
                        <form action={markCommissionPaidAction}>
                          <input type="hidden" name="jobId" value={j.id} />
                          <button
                            type="submit"
                            className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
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

        {/* Staff Password Reset (Manager & Admin Only) */}
        {canResetPasswords && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  Staff Password Resets (Manager &amp; Admin Only)
                </h2>
                <p className="text-xs text-slate-500">
                  Resetting a password generates a random temporary password,
                  emails it via Titan SMTP, and forces the staff member to set a
                  new password on next login.
                </p>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {resettableUsers.map((u) => {
                const roles = userRolesMap.get(u.id) || [];
                return (
                  <div
                    key={u.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                          {u.staffCode || u.id}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {u.name}
                        </span>
                        {roles.map((r) => (
                          <span
                            key={r}
                            className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold"
                          >
                            {r}
                          </span>
                        ))}
                        {u.mustChangePassword && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            Must Change Password
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </div>
                    <ResetPasswordButton userId={u.id} userName={u.name} />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
