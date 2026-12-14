import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { jobDispatchRequests, jobs, leads, payments, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { markCommissionPaidAction } from "@/actions/finance";
import { formatCurrency, formatDateTime, isOverdue } from "@/lib/format";
import {
  TrendingUp,
  Clock,
  Briefcase,
  DollarSign,
  AlertTriangle,
  Award,
} from "lucide-react";

export default async function DashboardPage() {
  const user = await requirePagePermission("dashboard:management");
  const canManageCommissions = hasPermission(user, "commissions:manage");
  const db = await getDb();
  await ensureSeeded(db);

  const [allLeads, allJobs, allPayments, allUsers, pendingDispatchReqs] =
    await Promise.all([
      db.select().from(leads).orderBy(desc(leads.updatedAt)),
      db.select().from(jobs).orderBy(desc(jobs.updatedAt)),
      db.select().from(payments),
      db.select().from(users),
      db
        .select()
        .from(jobDispatchRequests)
        .where(eq(jobDispatchRequests.status, "PENDING"))
        .orderBy(desc(jobDispatchRequests.createdAt)),
    ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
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

  return (
    <AppShell user={user} activePath="/dashboard">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Management Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Live D1 operational metrics: sales conversions, overdue follow-ups,
            unassigned jobs, pending deposits, cleaner-held cash, and sales
            commissions.
          </p>
        </div>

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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Sales Conversions</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2">
              {bookedLeads.length} / {allLeads.length} ({conversionRate}%)
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Confirmed bookings with verified deposit or exception
            </div>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
              <span>Overdue Follow-Ups</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-2">
              {overdueFollowUps.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Open leads past their scheduled follow-up time
            </div>
          </div>

          <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
              <span>Unassigned Jobs</span>
              <Briefcase className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-2">
              {unassignedJobs.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Confirmed jobs needing cleaner dispatch
            </div>
          </div>

          <div className="bg-white border border-orange-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-orange-700">
              <span>Pending $100 Deposits</span>
              <DollarSign className="w-4 h-4 text-orange-600" />
            </div>
            <div className="text-2xl font-bold text-orange-700 mt-2">
              {pendingDeposits.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Awaiting manager verification to book
            </div>
          </div>

          <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
              <span>Cash Held by Cleaners</span>
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-2">
              {formatCurrency(cashHeldAmount)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {cashHeldPayments.length} unremitted cash collection(s)
            </div>
          </div>

          <div className="bg-white border border-indigo-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
              <span>Pending Commissions</span>
              <Award className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-bold text-indigo-700 mt-2">
              {formatCurrency(pendingCommissionsTotal)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Across {pendingCommissionJobs.length} booked job(s)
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

        {/* Pending Commissions Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
            Sales Commissions Queue
          </div>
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
    </AppShell>
  );
}
