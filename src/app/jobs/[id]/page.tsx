import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
  integrationSettings,
  jobDispatchRequests,
  jobPhotos,
  jobs,
  leads,
  paymentLinks,
  payments,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { CleanerJobPhotos } from "@/components/CleanerJobPhotos";
import {
  assignCleanerAction,
  logCleanerNotificationAction,
  requestJobDispatchAction,
  sendJobOfferToCleanerAction,
  updateJobStatusAction,
} from "@/actions/jobs";
import {
  directDeleteRecordAction,
  requestDeletionAction,
} from "@/actions/deletions";
import { createPaymentLinkAction } from "@/actions/integrations";
import {
  formatCurrency,
  formatJobStatus,
  JOB_LIFECYCLE_STAGES,
  JOB_STATUS_COLORS,
  normalizeJobStatus,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  ArrowLeft,
  Bell,
  Lock,
  Wallet,
  Send,
  CheckCircle2,
  XCircle,
} from "lucide-react";

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePagePermission("jobs:read");
  const canManage = hasPermission(user, "jobs:manage");
  const canDispatch = hasPermission(user, "jobs:dispatch");
  const canRequestDispatch = hasPermission(user, "jobs:request_dispatch");
  const canFinance = hasPermission(user, "finance:view");
  const canDirectDelete = hasPermission(user, "records:delete");
  const canRequestDeleteJob = hasPermission(user, "delete:request_all");
  const { id } = await params;

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const job = (await db.select().from(jobs).where(eq(jobs.id, id)).limit(1))[0];
  if (!job) notFound();

  const [
    leadRows,
    allCleaners,
    jobPayments,
    allUsers,
    dispatchRequests,
    jobPaymentLinks,
    integrationRows,
    photosForJob,
  ] = await Promise.all([
    db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1),
    db.select().from(cleaners).where(eq(cleaners.isActive, true)),
    db
      .select()
      .from(payments)
      .where(eq(payments.jobId, job.id))
      .orderBy(desc(payments.recordedAt)),
    db.select().from(users),
    db
      .select()
      .from(jobDispatchRequests)
      .where(eq(jobDispatchRequests.jobId, job.id))
      .orderBy(desc(jobDispatchRequests.createdAt)),
    db
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.jobId, job.id))
      .orderBy(desc(paymentLinks.createdAt)),
    db.select().from(integrationSettings).limit(1),
    db
      .select()
      .from(jobPhotos)
      .where(eq(jobPhotos.jobId, job.id))
      .orderBy(desc(jobPhotos.createdAt)),
  ]);

  const paymentCfg = integrationRows[0];
  const paymentLinksEnabled = Boolean(
    paymentCfg?.paymentProviderApproved &&
      paymentCfg.paymentProvider !== "NONE"
  );

  const lead = leadRows[0];
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c]));
  const totalCollected = jobPayments.reduce((sum, p) => sum + p.amount, 0);
  const balanceRemaining = Math.max(0, job.totalAmount - totalCollected);
  const offeredCleaner = job.offeredCleanerId
    ? cleanerMap.get(job.offeredCleanerId)
    : null;
  const normalizedStatus = normalizeJobStatus(job.status);
  const currentStageIndex = JOB_LIFECYCLE_STAGES.findIndex(
    (s) => s.value === normalizedStatus
  );
  const nextStage =
    currentStageIndex >= 0 && currentStageIndex < JOB_LIFECYCLE_STAGES.length - 1
      ? JOB_LIFECYCLE_STAGES[currentStageIndex + 1]
      : null;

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
                {formatJobStatus(job.status)}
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

        {/* 8-Stage Job Workflow Stepper */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Job Workflow Progress ({currentStageIndex + 1} /{" "}
              {JOB_LIFECYCLE_STAGES.length})
            </h2>
            {canManage && nextStage && (
              <form action={updateJobStatusAction}>
                <input type="hidden" name="jobId" value={job.id} />
                <input type="hidden" name="status" value={nextStage.value} />
                <input type="hidden" name="notes" value={job.notes || ""} />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Advance → {nextStage.label}
                </button>
              </form>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {JOB_LIFECYCLE_STAGES.map((stage, idx) => {
              const isDone = idx < currentStageIndex;
              const isCurrent = idx === currentStageIndex;
              return (
                <div
                  key={stage.value}
                  className={`p-2.5 rounded-lg border text-center transition ${
                    isCurrent
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : isDone
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-slate-50 text-slate-400 border-slate-200"
                  }`}
                >
                  <div className="text-[10px] font-bold opacity-80">
                    Step {idx + 1}
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5 leading-tight">
                    {stage.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Cleaner Offer / Sales Dispatch Request / Lifecycle */}
          <div className="lg:col-span-2 space-y-6">
            {/* Cleaner Offer Status Banner */}
            {job.offerStatus !== "NONE" && (
              <div
                className={`p-4 rounded-xl border text-sm ${
                  job.offerStatus === "ACCEPTED"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : job.offerStatus === "DECLINED"
                      ? "bg-rose-50 border-rose-200 text-rose-900"
                      : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <div className="font-bold flex items-center gap-2">
                  {job.offerStatus === "ACCEPTED" && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  )}
                  {job.offerStatus === "DECLINED" && (
                    <XCircle className="w-4 h-4 text-rose-600" />
                  )}
                  Cleaner Offer Status: {job.offerStatus.replaceAll("_", " ")}
                </div>
                <div className="text-xs mt-1">
                  Cleaner: <strong>{offeredCleaner?.name || job.offeredCleanerId}</strong> •
                  Sent by {job.offeredById ? userMap.get(job.offeredById) : "—"} on{" "}
                  {formatDateTime(job.offeredAt)}
                  {job.cleanerResponseAt &&
                    ` • Responded ${formatDateTime(job.cleanerResponseAt)}`}
                  {job.cleanerDeclineReason &&
                    ` • Decline Reason: "${job.cleanerDeclineReason}"`}
                </div>
              </div>
            )}

            {/* Owner / Manager: Send Job Offer to Cleaner (Cleaner Accepts/Declines) */}
            {canDispatch && (
              <div className="bg-white border border-indigo-200 rounded-xl p-5 shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Send className="w-4 h-4 text-indigo-600" />
                    Send Job Offer to Cleaner (Accept / Decline Workflow)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sends this job to the selected cleaner&apos;s portal. The
                    cleaner can Accept or Decline it.
                  </p>
                </div>
                <form
                  action={sendJobOfferToCleanerAction}
                  className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
                >
                  <input type="hidden" name="jobId" value={job.id} />
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Select Cleaner *
                    </label>
                    <select
                      name="cleanerId"
                      required
                      defaultValue={job.offeredCleanerId || job.cleanerId || ""}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Choose cleaner...</option>
                      {allCleaners.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.serviceAreas})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Offered Payout ($) (auto if blank)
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
                    Send Job Offer
                  </button>
                </form>
              </div>
            )}

            {/* Sales Rep: Request Dispatch from Manager / Owner */}
            {canRequestDispatch && !canDispatch && (
              <div className="bg-white border border-amber-200 rounded-xl p-5 shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Send className="w-4 h-4 text-amber-600" />
                    Request Cleaner Dispatch from Manager / Owner
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sales Reps cannot send jobs directly to cleaners. Submit a
                    dispatch request here for an Owner or Manager to approve and
                    send.
                  </p>
                </div>
                <form
                  action={requestJobDispatchAction}
                  className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
                >
                  <input type="hidden" name="jobId" value={job.id} />
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Suggested Cleaner (optional)
                    </label>
                    <select
                      name="preferredCleanerId"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Any available cleaner</option>
                      {allCleaners.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.serviceAreas})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Note for Manager / Owner
                    </label>
                    <input
                      name="notes"
                      placeholder="Urgent tomorrow 9am slot..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Send Dispatch Request
                  </button>
                </form>
              </div>
            )}

            {/* Dispatch Request History for this Job */}
            {dispatchRequests.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-2.5">
                <h2 className="text-xs font-bold uppercase text-slate-500">
                  Sales Dispatch Requests for {job.id}
                </h2>
                {dispatchRequests.map((r) => (
                  <div
                    key={r.id}
                    className="text-xs p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-indigo-700 mr-2">
                        {r.id}
                      </span>
                      Requested by{" "}
                      <strong>{userMap.get(r.requestedById)}</strong>
                      {r.preferredCleanerId &&
                        ` • Suggested: ${cleanerMap.get(r.preferredCleanerId)?.name || r.preferredCleanerId}`}
                      {r.notes && ` • "${r.notes}"`}
                    </div>
                    <span className="font-semibold text-slate-700">
                      {r.status} ({formatDateTime(r.createdAt)})
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Direct Assignment & Manual Notification Log (Manager / Owner) */}
            {canManage && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <h2 className="text-sm font-bold text-slate-900">
                  Direct Cleaner Assignment & Manual Notification Log
                </h2>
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
                      Agreed Payout ($)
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
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Direct Assign
                  </button>
                </form>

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

                    {job.cleanerId && (
                      <form
                        action={logCleanerNotificationAction}
                        className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-2"
                      >
                        <input type="hidden" name="jobId" value={job.id} />
                        <select
                          name="channel"
                          className="w-full sm:w-auto px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="WhatsApp">WhatsApp</option>
                          <option value="SMS">SMS</option>
                          <option value="Phone Call">Phone Call</option>
                        </select>
                        <button
                          type="submit"
                          className="w-full sm:w-auto px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Log Cleaner Notified
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Before & After Work Photos Gallery (Visible to Sales, Manager, Owner) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Before &amp; After Work Photos (Cloudflare R2)
                </h2>
                <p className="text-xs text-slate-500">
                  Captured by the cleaner during the job and viewable by Sales,
                  Manager, Owner, and the assigned Cleaner. Tap any photo to
                  view full size.
                </p>
              </div>
              <CleanerJobPhotos
                jobId={job.id}
                photos={photosForJob.map((p) => ({
                  id: p.id,
                  phase: p.phase,
                  createdAt: p.createdAt,
                  uploadedByName: userMap.get(p.uploadedById),
                }))}
                canUpload={canManage}
              />
            </div>

            {/* Job Lifecycle */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                Job Lifecycle (Booking confirmed → Job closed)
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
                        defaultValue={normalizedStatus}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {JOB_LIFECYCLE_STAGES.map((stage, idx) => (
                          <option key={stage.value} value={stage.value}>
                            {idx + 1}. {stage.label}
                          </option>
                        ))}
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
                  Current stage: <strong>{formatJobStatus(job.status)}</strong>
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

            {/* Balance Payment Link Generator (when approved provider is active) */}
            {paymentLinksEnabled && balanceRemaining > 0 && canFinance && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Send Balance Payment Link ({paymentCfg?.paymentProvider})
                </div>
                <form action={createPaymentLinkAction} className="space-y-2">
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="leadId" value={job.leadId} />
                  <input type="hidden" name="purpose" value="BALANCE" />
                  <input
                    type="hidden"
                    name="amount"
                    value={balanceRemaining.toFixed(2)}
                  />
                  <div className="space-y-1.5 text-xs text-slate-700">
                    <div className="font-medium text-slate-600">
                      Send to customer via (tick 1, 2, or all 3):
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          name="sendChannels"
                          value="EMAIL"
                          defaultChecked={Boolean(lead?.email)}
                          disabled={!lead?.email}
                        />
                        <span
                          className={
                            !lead?.email ? "text-slate-400" : "font-medium"
                          }
                        >
                          Email{!lead?.email ? " (no email)" : ""}
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          name="sendChannels"
                          value="WHATSAPP"
                          defaultChecked={!lead?.email}
                        />
                        <span className="font-medium">WhatsApp</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          name="sendChannels"
                          value="SMS"
                        />
                        <span className="font-medium">SMS / Carrier</span>
                      </label>
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Generate Link ({formatCurrency(balanceRemaining)})
                  </button>
                </form>
                {jobPaymentLinks.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-2 rounded bg-indigo-50/60 border border-indigo-100 text-[11px] break-all"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono text-[#0a6c7a]">{pl.id}</span>
                      <span>{pl.status}</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{pl.url}</div>
                  </div>
                ))}
              </div>
            )}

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

            {/* Delete Job (Admin) or Request Deletion (Manager -> Owner) */}
            {(canDirectDelete || canRequestDeleteJob) && (
              <div className="pt-4 border-t border-rose-200 space-y-2.5">
                <div className="text-xs font-bold text-rose-900">
                  {canDirectDelete
                    ? "Admin: Delete Job"
                    : "Request Owner to Delete Job"}
                </div>
                {canDirectDelete ? (
                  <form action={directDeleteRecordAction}>
                    <input type="hidden" name="entityType" value="JOB" />
                    <input type="hidden" name="entityId" value={job.id} />
                    <input type="hidden" name="redirectAfter" value="true" />
                    <button
                      type="submit"
                      className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Permanently Delete Job
                    </button>
                  </form>
                ) : (
                  <form action={requestDeletionAction} className="space-y-2">
                    <input type="hidden" name="entityType" value="JOB" />
                    <input type="hidden" name="entityId" value={job.id} />
                    <input
                      type="hidden"
                      name="entityLabel"
                      value={`${job.id} — ${lead?.customerName || job.serviceType}`}
                    />
                    <input
                      name="reason"
                      required
                      placeholder="Reason for Owner to delete this job..."
                      className="w-full px-2.5 py-1.5 text-xs border border-rose-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Request Job Deletion
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
