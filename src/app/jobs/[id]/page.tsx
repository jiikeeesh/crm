import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { cleaners, jobs, leads, payments, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  assignCleanerAction,
  logCleanerNotificationAction,
  updateJobStatusAction,
} from "@/actions/jobs";
import {
  formatCurrency,
  formatDateTime,
  JOB_STATUS_COLORS,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";
import { ArrowLeft, Bell, Lock, Wallet } from "lucide-react";

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePagePermission("jobs:read");
  const canManage = hasPermission(user, "jobs:manage");
  const canFinance = hasPermission(user, "finance:view");
  const { id } = await params;

  const db = await getDb();
  await ensureSeeded(db);

  const job = (await db.select().from(jobs).where(eq(jobs.id, id)).limit(1))[0];
  if (!job) notFound();

  const [leadRows, allCleaners, jobPayments, allUsers] = await Promise.all([
    db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1),
    db.select().from(cleaners).where(eq(cleaners.isActive, true)),
    db
      .select()
      .from(payments)
      .where(eq(payments.jobId, job.id))
      .orderBy(desc(payments.recordedAt)),
    db.select().from(users),
  ]);

  const lead = leadRows[0];
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const totalCollected = jobPayments.reduce((sum, p) => sum + p.amount, 0);
  const balanceRemaining = Math.max(0, job.totalAmount - totalCollected);

  return (
    <AppShell user={user} activePath="/jobs">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/jobs"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Job Board
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">
                <span className="font-mono text-indigo-700 mr-2">{job.id}</span>
                {lead?.customerName}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  JOB_STATUS_COLORS[job.status] || ""
                }`}
              >
                {job.status.replaceAll("_", " ")}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                }`}
              >
                {job.paymentStatus.replaceAll("_", " ")}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Lead{" "}
              <Link
                href={`/leads/${job.leadId}`}
                className="font-mono text-indigo-600 hover:underline"
              >
                {job.leadId}
              </Link>{" "}
              • {job.serviceType} • {job.serviceAddress} • {job.scheduledDate}{" "}
              {job.scheduledTime || ""}
            </p>
          </div>

          {canFinance && (
            <Link
              href="/finance"
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg"
            >
              <Wallet className="w-4 h-4" />
              Manage Payments in Finance
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Dispatch, Notification & Lifecycle */}
          <div className="lg:col-span-2 space-y-6">
            {/* Cleaner Assignment */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                1. Cleaner Assignment & Payout
              </h2>
              {canManage ? (
                <form
                  action={assignCleanerAction}
                  className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
                >
                  <input type="hidden" name="jobId" value={job.id} />
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Assigned Cleaner
                    </label>
                    <select
                      name="cleanerId"
                      defaultValue={job.cleanerId || ""}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">— Unassigned —</option>
                      {allCleaners.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.serviceAreas})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Agreed Payout ($) (auto if blank)
                    </label>
                    <input
                      name="cleanerPayoutAmount"
                      type="number"
                      step="0.01"
                      defaultValue={job.cleanerPayoutAmount || ""}
                      placeholder="Auto from cleaner rate"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Assign Cleaner
                  </button>
                </form>
              ) : (
                <p className="text-sm text-slate-600">
                  Cleaner ID: {job.cleanerId || "Unassigned"} • Payout:{" "}
                  {formatCurrency(job.cleanerPayoutAmount)}
                </p>
              )}

              {/* Manual Cleaner Notification Log */}
              <div className="pt-4 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-indigo-600" />
                      Manual Cleaner Notification Log
                    </div>
                    {job.cleanerNotifiedAt ? (
                      <p className="text-xs text-emerald-700 mt-0.5">
                        Notified via{" "}
                        <strong>{job.cleanerNotificationChannel}</strong> on{" "}
                        {formatDateTime(job.cleanerNotifiedAt)} by{" "}
                        {job.cleanerNotifiedById
                          ? userMap.get(job.cleanerNotifiedById)
                          : "—"}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Cleaner has not been manually notified yet.
                      </p>
                    )}
                  </div>

                  {canManage && job.cleanerId && (
                    <form
                      action={logCleanerNotificationAction}
                      className="flex items-center gap-2"
                    >
                      <input type="hidden" name="jobId" value={job.id} />
                      <select
                        name="channel"
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="SMS">SMS</option>
                        <option value="Phone Call">Phone Call</option>
                      </select>
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Log Cleaner Notified
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Job Lifecycle */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                2. Job Lifecycle (Booking Confirmed → Job Closed)
              </h2>
              {canManage ? (
                <form action={updateJobStatusAction} className="space-y-3">
                  <input type="hidden" name="jobId" value={job.id} />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Lifecycle Stage
                      </label>
                      <select
                        name="status"
                        defaultValue={job.status}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="BOOKING_CONFIRMED">
                          1. Booking Confirmed
                        </option>
                        <option value="CLEANER_ASSIGNED">
                          2. Cleaner Assigned
                        </option>
                        <option value="CLEANER_NOTIFIED">
                          3. Cleaner Notified
                        </option>
                        <option value="IN_PROGRESS">4. In Progress</option>
                        <option value="COMPLETED">5. Completed</option>
                        <option value="JOB_CLOSED">6. Job Closed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Job Notes
                      </label>
                      <input
                        name="notes"
                        defaultValue={job.notes || ""}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Update Lifecycle Stage
                  </button>
                </form>
              ) : (
                <p className="text-sm text-slate-600">
                  Current stage: <strong>{job.status}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Financial Summary & Locked Payments */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Job Ledger Summary
            </h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Job Total</span>
                <span className="font-semibold">
                  {formatCurrency(job.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Recorded Payments</span>
                <span className="font-semibold text-emerald-700">
                  {formatCurrency(totalCollected)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="text-slate-700 font-medium">
                  Remaining Balance
                </span>
                <span className="font-bold text-slate-900">
                  {formatCurrency(balanceRemaining)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 pt-2">
                <span>Sales Commission</span>
                <span>
                  {formatCurrency(job.commissionAmount)} (
                  {job.commissionPaid ? "Paid" : "Pending"})
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Lock className="w-3 h-3 text-slate-400" />
                Locked Payment Entries
              </div>
              {jobPayments.map((p) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                >
                  <div className="flex justify-between font-semibold">
                    <span className="font-mono text-indigo-700">{p.id}</span>
                    <span>{formatCurrency(p.amount)}</span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    {p.kind} • {p.method.replaceAll("_", " ")} •{" "}
                    <strong>{p.status.replaceAll("_", " ")}</strong>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    By {userMap.get(p.recordedById)} •{" "}
                    {formatDateTime(p.recordedAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
