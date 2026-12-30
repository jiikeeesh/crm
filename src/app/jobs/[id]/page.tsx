import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { getCachedIntegrationSettings } from "@/lib/cache";
import {
  cleaners,
  jobDispatchRequests,
  jobExtraServices,
  jobPhotos,
  jobReviews,
  jobs,
  leads,
  paymentLinks,
  payments,
  refundRequests,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import { CleanerJobPhotos } from "@/components/CleanerJobPhotos";
import { BeforeAfterSlider } from "@/components/BeforeAfterSlider";
import { StepProgressBar } from "@/components/StepProgressBar";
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
import { StripePaymentQrCard } from "@/components/StripePaymentQrCard";
import { StripeInvoicesPanel } from "@/components/StripeInvoicesPanel";
import {
  RefundPaymentButton,
  ReviewRefundRequestButtons,
} from "@/components/RefundPaymentButton";
import { FinalInvoiceComposerCard } from "@/components/FinalInvoiceComposerCard";
import { JobExtraServicesCard } from "@/components/JobExtraServicesCard";
import { BankTransferVerifyCard } from "@/components/BankTransferVerifyCard";
import { LeadScopeItemsCard } from "@/components/LeadScopeItemsCard";
import { JobReviewApprovalCard } from "@/components/JobReviewApprovalCard";
import { getBankTransferDetails } from "@/lib/titan-smtp";
import {
  buildItemizedQuoteRows,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
import {
  DEPOSIT_TOTAL_AUD,
  getPaymentLinkExpiresAt,
} from "@/lib/stripe-checkout";
import {
  formatCurrency,
  formatJobStatus,
  JOB_LIFECYCLE_STAGES,
  JOB_STATUS_COLORS,
  normalizeJobStatus,
  parseCalendarDateIso,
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
  const canRequestRefund = hasPermission(user, "payments:refund_request");
  const canApproveRefund = hasPermission(user, "payments:refund_approve");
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
    jobRefundRequests,
    extraServicesForJob,
    jobReviewRows,
  ] = await Promise.all([
    db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1),
    db.select().from(cleaners),
    db
      .select()
      .from(payments)
      .where(
        or(
          eq(payments.jobId, job.id),
          and(eq(payments.leadId, job.leadId), isNull(payments.jobId))
        )
      )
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
    getCachedIntegrationSettings(db),
    db
      .select()
      .from(jobPhotos)
      .where(eq(jobPhotos.jobId, job.id))
      .orderBy(desc(jobPhotos.createdAt)),
    db
      .select()
      .from(refundRequests)
      .where(
        or(
          eq(refundRequests.jobId, job.id),
          eq(refundRequests.leadId, job.leadId)
        )
      )
      .orderBy(desc(refundRequests.requestedAt)),
    db
      .select()
      .from(jobExtraServices)
      .where(eq(jobExtraServices.jobId, job.id))
      .orderBy(desc(jobExtraServices.createdAt))
      .catch(() => []),
    db
      .select()
      .from(jobReviews)
      .where(eq(jobReviews.jobId, job.id))
      .orderBy(desc(jobReviews.createdAt))
      .limit(1)
      .catch(() => []),
  ]);
  const jobReviewRecord = jobReviewRows[0] || null;

  const paymentCfg = integrationRows;
  const paymentLinksEnabled = Boolean(
    paymentCfg?.paymentProviderApproved &&
      paymentCfg.paymentProvider !== "NONE"
  );

  const lead = leadRows[0];
  const userById = new Map(allUsers.map((u) => [u.id, u]));
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c]));
  const activeCleaners = allCleaners.filter((c) => {
    if (!c.isActive) return false;
    if (c.userId) {
      const linkedUser = userById.get(c.userId);
      if (!linkedUser || !linkedUser.isActive || linkedUser.mustChangePassword) {
        return false;
      }
    }
    return true;
  });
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

        {/* 8-Stage Job Workflow Stepper (Steps Style #8) */}
        <StepProgressBar
          title="Job Workflow Progress"
          currentIndex={currentStageIndex}
          steps={JOB_LIFECYCLE_STAGES.map((s) => ({ label: s.label }))}
          rightSlot={
            canManage && nextStage ? (
              <form action={updateJobStatusAction}>
                <input type="hidden" name="jobId" value={job.id} />
                <input type="hidden" name="status" value={nextStage.value} />
                <input type="hidden" name="notes" value={job.notes || ""} />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-full cursor-pointer shadow-xs"
                >
                  Advance → {nextStage.label}
                </button>
              </form>
            ) : undefined
          }
        />

        {/* Sticky Quick-Control Bar for 1-click job section navigation */}
        <div className="sticky top-14 md:top-2 z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <a
              href="#job-dispatch"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Cleaner &amp; Dispatch
            </a>
            <a
              href="#job-stage"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Schedule &amp; Stage
            </a>
            <a
              href="#job-payments"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Payments &amp; Invoices
            </a>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold px-2">
            <span className="text-slate-600">
              Total: {formatCurrency(job.totalAmount)}
            </span>
            <span className="text-[#0a6c7a]">
              Balance: {formatCurrency(Math.max(0, job.totalAmount - totalCollected))}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Cleaner Offer / Sales Dispatch Request / Lifecycle */}
          <div className="lg:col-span-2 space-y-6">
            {/* Internal Customer Review & Google Approval Gate */}
            <JobReviewApprovalCard
              review={jobReviewRecord}
              canApprove={
                canManage ||
                hasPermission(user, "admin:manage") ||
                hasPermission(user, "dashboard:management")
              }
            />

            {/* Cleaner-Added Extra Services & Pending Price Requests */}
            <JobExtraServicesCard
              jobId={job.id}
              items={extraServicesForJob.map((ex) => ({
                id: ex.id,
                serviceName: ex.serviceName,
                qty: ex.qty,
                unitPriceExGst: ex.unitPriceExGst,
                totalInclGst: ex.totalInclGst,
                status: ex.status,
                notes: ex.notes,
                requestedByName: ex.requestedByName,
                createdAt: ex.createdAt,
              }))}
              canPrice={
                canManage ||
                canFinance ||
                hasPermission(user, "leads:write") ||
                hasPermission(user, "invoices:manage")
              }
            />

            {/* Two-Way Synced Services & Add-Ons Breakdown (Job <-> Lead) */}
            {job.leadId && (() => {
              const scope = parseQuoteScopeDetails(lead?.notes || job.notes || null);
              const pricedExtras = extraServicesForJob.filter(
                (ex) =>
                  ex.status !== "PENDING_PRICE" &&
                  ex.unitPriceExGst !== null &&
                  Number(ex.unitPriceExGst) > 0
              );
              const extrasTotalIncl = pricedExtras.reduce(
                (sum, ex) => sum + Number(ex.totalInclGst || 0),
                0
              );
              const baseTotalIncl = Math.max(
                0,
                Number((job.totalAmount - extrasTotalIncl).toFixed(2))
              );
              const baseItems =
                baseTotalIncl > 0
                  ? buildItemizedQuoteRows({
                      serviceTitle: job.serviceType || "Cleaning Service",
                      serviceAddress: job.serviceAddress,
                      totalInclGst: baseTotalIncl,
                      scope,
                    }).map((li) => {
                      const qtyNum = Math.max(1, Number(li.qty) || 1);
                      return {
                        title: li.title,
                        qty: qtyNum,
                        rateExGst: Number((li.unitExGst / qtyNum).toFixed(2)),
                      };
                    })
                  : [];
              const extraItems = pricedExtras.map((ex) => ({
                title: ex.serviceName,
                qty: Math.max(1, Number(ex.qty) || 1),
                rateExGst: Number(ex.unitPriceExGst || 0),
              }));
              return (
                <LeadScopeItemsCard
                  leadId={job.leadId}
                  jobId={job.id}
                  customerEmail={lead?.email}
                  initialItems={[...baseItems, ...extraItems]}
                  canEdit={
                    canManage ||
                    canFinance ||
                    hasPermission(user, "leads:write")
                  }
                  hasLinkedJob={true}
                />
              );
            })()}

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
                      {activeCleaners.map((c) => (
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
                      {activeCleaners.map((c) => (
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

            {/* Editable Final Tax Invoice Composer (Adjust Work Done / Excluded Items) */}
            {(canManage || canFinance || hasPermission(user, "invoices:manage")) && (() => {
              const scope = parseQuoteScopeDetails(lead?.notes || job.notes || null);
              const pricedExtras = extraServicesForJob.filter(
                (ex) =>
                  ex.status !== "PENDING_PRICE" &&
                  ex.unitPriceExGst !== null &&
                  Number(ex.unitPriceExGst) > 0
              );
              const extrasTotalIncl = pricedExtras.reduce(
                (sum, ex) => sum + Number(ex.totalInclGst || 0),
                0
              );
              const baseTotalIncl = Math.max(
                0,
                Number((job.totalAmount - extrasTotalIncl).toFixed(2))
              );
              const baseLineItems =
                baseTotalIncl > 0
                  ? buildItemizedQuoteRows({
                      serviceTitle: job.serviceType,
                      serviceAddress: job.serviceAddress,
                      totalInclGst: baseTotalIncl,
                      scope,
                    }).map((li) => {
                      const qtyNum = Math.max(1, Number(li.qty) || 1);
                      return {
                        description: li.title,
                        subtitle: li.subtitle,
                        qty: qtyNum,
                        rateExGst: Number((li.unitExGst / qtyNum).toFixed(2)),
                      };
                    })
                  : [];
              const extraLineItems = pricedExtras.map((ex) => ({
                description: ex.serviceName,
                subtitle: ex.notes
                  ? `Add-On Service • ${ex.notes}`
                  : "Add-On Service",
                qty: Math.max(1, Number(ex.qty) || 1),
                rateExGst: Number(ex.unitPriceExGst || 0),
              }));
              return (
                <FinalInvoiceComposerCard
                  jobId={job.id}
                  customerEmail={lead?.email}
                  initialItems={[...baseLineItems, ...extraLineItems]}
                  totalPaid={totalCollected}
                />
              );
            })()}

            {/* Direct Assignment & Manual Notification Log (Manager / Owner) */}
            {canManage && (
              <div
                id="job-dispatch"
                className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
              >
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
                      {activeCleaners.map((c) => (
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
              <BeforeAfterSlider
                photos={photosForJob.map((p) => ({
                  id: p.id,
                  phase: p.phase,
                  createdAt: p.createdAt,
                }))}
              />
              <CleanerJobPhotos
                jobId={job.id}
                photos={photosForJob.map((p) => ({
                  id: p.id,
                  phase: p.phase,
                  createdAt: p.createdAt,
                  uploadedByName: userMap.get(p.uploadedById),
                }))}
                canUpload={canManage}
                canManagePhotos={hasPermission(user, "photos:manage")}
              />
            </div>

            {/* Job Lifecycle */}
            <div
              id="job-stage"
              className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900">
                Job Lifecycle (Booking confirmed → Job closed)
              </h2>
              {canManage ? (
                <form action={updateJobStatusAction} className="space-y-3">
                  <input type="hidden" name="jobId" value={job.id} />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Scheduled Date (Syncs to Cleaner Calendar)
                      </label>
                      <input
                        name="scheduledDate"
                        type="date"
                        defaultValue={
                          parseCalendarDateIso(job.scheduledDate) || ""
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Scheduled Time
                      </label>
                      <input
                        name="scheduledTime"
                        type="text"
                        defaultValue={job.scheduledTime || ""}
                        placeholder="e.g. 09:00 AM"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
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
                    Save Schedule &amp; Lifecycle Stage
                  </button>
                </form>
              ) : (
                <p className="text-sm text-slate-600">
                  Current stage: <strong>{formatJobStatus(job.status)}</strong>
                </p>
              )}
            </div>

            {/* Stripe Invoices for this Job / Client */}
            <StripeInvoicesPanel
              jobId={job.id}
              leadId={job.leadId}
              defaultCustomerName={lead?.customerName || null}
              defaultCustomerEmail={lead?.email || null}
              defaultCustomerPhone={lead?.phone || null}
              compact
            />
          </div>

          {/* Right Column: Financial Summary & Locked Payments */}
          <div
            id="job-payments"
            className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
          >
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

            {/* Stripe Payment Link & QR Generator (30-min expiry + automatic verification) */}
            {paymentLinksEnabled && balanceRemaining > 0 && (canFinance || canManage || canRequestDispatch) && (
              <div className="pt-3 border-t border-slate-100">
                <StripePaymentQrCard
                  jobId={job.id}
                  leadId={job.leadId}
                  purpose={
                    job.paymentStatus === "UNPAID" ? "DEPOSIT" : "BALANCE"
                  }
                  defaultAmount={
                    job.paymentStatus === "UNPAID"
                      ? DEPOSIT_TOTAL_AUD
                      : balanceRemaining
                  }
                  title={
                    job.paymentStatus === "UNPAID"
                      ? "Square Deposit Link & QR ($100 + 10% GST = A$110.00)"
                      : `Square Balance Link & QR (${formatCurrency(balanceRemaining)})`
                  }
                  subtitle="Send link/QR or show QR to customer. Expires in 30 min and verifies payment automatically."
                  customerEmail={lead?.email}
                  customerPhone={lead?.phone}
                  initialLink={
                    jobPaymentLinks[0]
                      ? {
                          id: jobPaymentLinks[0].id,
                          url: jobPaymentLinks[0].url,
                          amount: jobPaymentLinks[0].amount,
                          purpose: jobPaymentLinks[0].purpose,
                          status: jobPaymentLinks[0].status,
                          createdAt: jobPaymentLinks[0].createdAt,
                          expiresAt: getPaymentLinkExpiresAt(
                            jobPaymentLinks[0].createdAt
                          ),
                        }
                      : null
                  }
                />
              </div>
            )}

            {/* Check & Verify Bank Transfer Received (Admin / Manager / Finance) */}
            {balanceRemaining > 0 &&
              (canFinance || canManage || hasPermission(user, "deposit:verify")) && (() => {
                const bank = getBankTransferDetails();
                return (
                  <div className="pt-3 border-t border-slate-100">
                    <BankTransferVerifyCard
                      jobId={job.id}
                      remainingBalance={balanceRemaining}
                      bankAccountName={bank.accountName}
                      bankBsb={bank.bsb}
                      bankAccountNumber={bank.accountNumber}
                    />
                  </div>
                );
              })()}

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Lock className="w-3 h-3 text-slate-400" />
                Locked Payment Entries (Advance &amp; Balance)
              </div>
              {jobPayments.map((p) => {
                const reqsForPayment = jobRefundRequests.filter(
                  (r) => r.paymentId === p.id
                );
                const pendingReq = reqsForPayment.find(
                  (r) => r.status === "PENDING"
                );
                const refundedSoFar = reqsForPayment
                  .filter((r) => r.status === "APPROVED")
                  .reduce((sum, r) => sum + Number(r.amount || 0), 0);
                const maxRefundable = Number(
                  Math.max(0, p.amount - refundedSoFar).toFixed(2)
                );
                const isRefundRow = p.kind === "REFUND" || p.amount < 0;

                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-lg border text-xs ${
                      isRefundRow
                        ? "bg-rose-50/70 border-rose-200"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono text-indigo-700">{p.id}</span>
                      <span className={isRefundRow ? "text-rose-700" : ""}>
                        {formatCurrency(p.amount)}
                      </span>
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {p.kind} • {p.method.replaceAll("_", " ")} •{" "}
                      <strong>{p.status.replaceAll("_", " ")}</strong>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      By {userMap.get(p.recordedById)} •{" "}
                      {formatDateTime(p.recordedAt)}
                    </div>

                    {!isRefundRow && (canRequestRefund || canApproveRefund) && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                        {pendingReq ? (
                          <div className="w-full space-y-2">
                            <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                              Refund Pending Approval ({pendingReq.id}): A$
                              {pendingReq.amount.toFixed(2)} — by{" "}
                              {userMap.get(pendingReq.requestedById) || "Staff"}
                              <div className="font-normal text-amber-900">
                                “{pendingReq.reason}”
                              </div>
                            </div>
                            {canApproveRefund && (
                              <ReviewRefundRequestButtons
                                requestId={pendingReq.id}
                                paymentId={p.id}
                                amount={pendingReq.amount}
                                reason={pendingReq.reason}
                                requestedByName={
                                  userMap.get(pendingReq.requestedById) ||
                                  "Staff"
                                }
                                isOnlinePayment={p.method === "ONLINE"}
                              />
                            )}
                          </div>
                        ) : maxRefundable > 0 ? (
                          <RefundPaymentButton
                            paymentId={p.id}
                            maxRefundAmount={maxRefundable}
                            kindLabel={p.kind}
                            methodLabel={p.method.replaceAll("_", " ")}
                            isOnlinePayment={p.method === "ONLINE"}
                            canDirectApprove={canApproveRefund}
                            compact
                          />
                        ) : (
                          <span className="text-[10px] font-semibold text-rose-700">
                            Fully Refunded
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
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
                  <ConfirmDeleteFormButton
                    action={directDeleteRecordAction}
                    hiddenFields={{
                      entityType: "JOB",
                      entityId: job.id,
                      redirectAfter: "true",
                    }}
                    title={`Delete Job ${job.id}?`}
                    description={`This will permanently delete job ${job.id} (${lead?.customerName || job.serviceType}). Locked payment ledger rows are preserved.`}
                    confirmLabel="Yes, Delete Job"
                    buttonLabel="Permanently Delete Job"
                    className="w-full py-2 px-4 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  />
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
