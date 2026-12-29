import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq, inArray, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
  jobExtraServices,
  jobPhotos,
  jobs,
  leads,
  paymentLinks,
  payments,
  users,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { CleanerJobPhotos } from "@/components/CleanerJobPhotos";
import { CleanerFinishJobPanel } from "@/components/CleanerFinishJobPanel";
import { CleanerJobCardButton } from "@/components/CleanerJobCardModal";
import { CleanerAcceptJobButton } from "@/components/CleanerAcceptJobButton";
import {
  CleanerAddServicePanel,
  type CleanerExtraServiceItem,
} from "@/components/CleanerAddServicePanel";
import { TimeGreeting } from "@/components/TimeGreeting";
import { getPaymentLinkExpiresAt } from "@/lib/stripe-checkout";
import {
  cleanerUpdateJobProgressAction,
  respondToJobOfferAction,
} from "@/actions/jobs";
import {
  formatCurrency,
  formatJobStatus,
  JOB_STATUS_COLORS,
  normalizeJobStatus,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  CheckCircle2,
  XCircle,
  MapPin,
  Calendar,
  Clock,
  Sparkles,
  ClipboardCheck,
  Phone,
  User,
  Wallet,
  Briefcase,
  Lock,
} from "lucide-react";

export default async function CleanerPortalPage() {
  const user = await requireUser();
  const canManageCleaners = hasPermission(user, "cleaners:manage");
  if (!hasPermission(user, "cleaner:portal") && !canManageCleaners) {
    redirect("/leads");
  }
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const myCleanerRows = await db
    .select()
    .from(cleaners)
    .where(eq(cleaners.userId, user.id))
    .limit(1);

  const myCleaner = myCleanerRows[0] || null;

  const [allLeads, allUsers, myJobs] = await Promise.all([
    db.select().from(leads),
    db.select().from(users),
    myCleaner
      ? db
          .select()
          .from(jobs)
          .where(
            or(
              eq(jobs.offeredCleanerId, myCleaner.id),
              eq(jobs.cleanerId, myCleaner.id)
            )
          )
          .orderBy(desc(jobs.updatedAt))
      : Promise.resolve([]),
  ]);

  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

  const myJobIds = myJobs.map((j) => j.id);
  const myLeadIds = Array.from(new Set(myJobs.map((j) => j.leadId)));
  const jobIdByLeadId = new Map(myJobs.map((j) => [j.leadId, j.id]));
  const [myJobPayments, myJobPhotos, myJobPaymentLinks, myJobExtras] =
    myJobIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(payments)
            .where(
              myLeadIds.length > 0
                ? or(
                    inArray(payments.jobId, myJobIds),
                    inArray(payments.leadId, myLeadIds)
                  )
                : inArray(payments.jobId, myJobIds)
            ),
          db
            .select()
            .from(jobPhotos)
            .where(inArray(jobPhotos.jobId, myJobIds))
            .orderBy(desc(jobPhotos.createdAt)),
          db
            .select()
            .from(paymentLinks)
            .where(inArray(paymentLinks.jobId, myJobIds))
            .orderBy(desc(paymentLinks.createdAt)),
          db
            .select()
            .from(jobExtraServices)
            .where(inArray(jobExtraServices.jobId, myJobIds))
            .orderBy(desc(jobExtraServices.createdAt))
            .catch(() => []),
        ])
      : [[], [], [], []];

  const extrasByJobMap = new Map<string, CleanerExtraServiceItem[]>();
  for (const ex of myJobExtras) {
    const arr = extrasByJobMap.get(ex.jobId) || [];
    arr.push({
      id: ex.id,
      serviceName: ex.serviceName,
      qty: ex.qty,
      unitPriceExGst: ex.unitPriceExGst,
      totalInclGst: ex.totalInclGst,
      status: ex.status,
      notes: ex.notes,
    });
    extrasByJobMap.set(ex.jobId, arr);
  }

  const latestLinkByJobMap = new Map<
    string,
    {
      id: string;
      url: string;
      amount: number;
      status: string;
      expiresAt: string;
    }
  >();
  for (const pl of myJobPaymentLinks) {
    if (!pl.jobId || latestLinkByJobMap.has(pl.jobId)) continue;
    latestLinkByJobMap.set(pl.jobId, {
      id: pl.id,
      url: pl.url,
      amount: pl.amount,
      status: pl.status,
      expiresAt: getPaymentLinkExpiresAt(pl.createdAt),
    });
  }

  const paidByJobMap = new Map<string, number>();
  for (const p of myJobPayments) {
    const targetJobId = p.jobId || (p.leadId ? jobIdByLeadId.get(p.leadId) : undefined);
    if (!targetJobId) continue;
    paidByJobMap.set(
      targetJobId,
      (paidByJobMap.get(targetJobId) || 0) + p.amount
    );
  }

  const photosByJobMap = new Map<
    string,
    { id: string; phase: string; createdAt: string }[]
  >();
  for (const ph of myJobPhotos) {
    const arr = photosByJobMap.get(ph.jobId) || [];
    arr.push({ id: ph.id, phase: ph.phase, createdAt: ph.createdAt });
    photosByJobMap.set(ph.jobId, arr);
  }

  const pendingOffers = myJobs.filter(
    (j) =>
      myCleaner &&
      j.offeredCleanerId === myCleaner.id &&
      j.offerStatus === "PENDING_CLEANER"
  );

  const acceptedJobs = myJobs.filter(
    (j) => myCleaner && j.cleanerId === myCleaner.id
  );

  const isCompletedStage = (status: string) => {
    const st = normalizeJobStatus(status);
    return (
      st === "JOB_COMPLETED" ||
      st === "FINAL_PAYMENT_CHECKED" ||
      st === "JOB_CLOSED"
    );
  };

  const activeJobs = acceptedJobs.filter((j) => !isCompletedStage(j.status));
  const completedJobs = acceptedJobs.filter((j) => isCompletedStage(j.status));

  const completedCommission = completedJobs.reduce(
    (sum, j) => sum + (j.cleanerPayoutAmount || 0),
    0
  );
  const pendingCommission = activeJobs.reduce(
    (sum, j) => sum + (j.cleanerPayoutAmount || 0),
    0
  );

  const declinedOffers = myJobs.filter(
    (j) =>
      myCleaner &&
      j.offeredCleanerId === myCleaner.id &&
      j.offerStatus === "DECLINED"
  );

  return (
    <AppShell
      user={user}
      activePath={canManageCleaners ? "/cleaners" : "/cleaner"}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <TimeGreeting
              userName={user.name}
              showLocalTime
              lightMode
              className="text-2xl font-bold text-slate-900 tracking-tight"
            />
            <p className="text-sm text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#0a6c7a] shrink-0" />
              {myCleaner
                ? `Cleaner Job Portal • ${myCleaner.name} (${myCleaner.id}) • ${myCleaner.serviceAreas} • ${myCleaner.availability}`
                : "Cleaner Job Portal • No cleaner profile is linked to this account."}
            </p>
          </div>
        </div>

        {/* Unified Pill Tab Switcher (identical placement on Directory & Cleaner Portal) */}
        {canManageCleaners && (
          <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5">
            <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              <Link
                href="/cleaners"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                Directory
              </Link>
              <Link
                href="/cleaner"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs transition whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                Portal
              </Link>
            </div>
          </div>
        )}

        {/* Cleaner Personal Report & Commission Summary (Locked Dashboard) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 crm-stagger">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Pending Offers</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1.5">
              {pendingOffers.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Awaiting your response
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Pending / Active</span>
              <Briefcase className="w-4 h-4 text-[#0a6c7a]" />
            </div>
            <div className="text-2xl font-bold text-[#0a6c7a] mt-1.5">
              {activeJobs.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              In progress &amp; upcoming
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Completed Jobs</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-1.5">
              {completedJobs.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Total jobs finished
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
              <span>My Commission</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-1.5">
              {formatCurrency(completedCommission)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Earned &bull; {formatCurrency(pendingCommission)} pending
            </div>
          </div>
        </div>

        {/* Pending Job Offers from Owner / Manager */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            Pending Job Offers ({pendingOffers.length})
          </h2>

          {pendingOffers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
              No pending job offers right now. When an Owner or Manager sends
              you a job, it will appear here for you to Accept or Decline.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pendingOffers.map((job) => {
                const lead = leadMap.get(job.leadId);
                const paidSoFar = paidByJobMap.get(job.id) || 0;
                const remainingBalance = Math.max(
                  0,
                  Number((job.totalAmount - paidSoFar).toFixed(2))
                );
                return (
                  <div
                    key={job.id}
                    className="bg-white border-2 border-indigo-200 rounded-xl p-5 shadow-sm space-y-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                            {job.id}
                          </span>
                          <CleanerJobCardButton
                            compact
                            job={{
                              id: job.id,
                              serviceType: job.serviceType,
                              statusLabel: formatJobStatus(job.status),
                              statusClass: JOB_STATUS_COLORS[job.status] || "",
                              scheduledDate: job.scheduledDate,
                              scheduledTime: job.scheduledTime,
                              serviceAddress: job.serviceAddress,
                              suburb: lead?.serviceArea || null,
                              clientName: lead?.customerName || "Customer",
                              clientPhone: lead?.phone || null,
                              notes: job.notes,
                              totalAmountFormatted: formatCurrency(job.totalAmount),
                              remainingBalanceFormatted: formatCurrency(remainingBalance),
                              hasRemainingBalance: remainingBalance > 0,
                              payoutFormatted: formatCurrency(job.cleanerPayoutAmount),
                            }}
                          />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mt-1">
                          {job.serviceType} — {lead?.customerName || "Customer"}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Sent by{" "}
                          {job.offeredById
                            ? userMap.get(job.offeredById)
                            : "Manager"}{" "}
                          • {formatDateTime(job.offeredAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Your Payout</div>
                        <div className="text-lg font-bold text-emerald-700">
                          {formatCurrency(job.cleanerPayoutAmount)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50 p-3 rounded-lg">
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-semibold">
                          {lead?.customerName || "Customer"}
                        </span>
                        {lead?.phone && (
                          <a
                            href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`}
                            className="inline-flex items-center gap-1 text-[#0a6c7a] font-mono font-semibold hover:underline ml-auto"
                          >
                            <Phone className="w-3 h-3" />
                            {lead.phone}
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-semibold">
                          {job.scheduledDate} {job.scheduledTime || ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>{job.serviceAddress}</span>
                      </div>
                      {job.notes && (
                        <div className="pt-1 text-slate-600">
                          <strong>Notes:</strong> {job.notes}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                      <CleanerAcceptJobButton
                        jobId={job.id}
                        serviceType={job.serviceType}
                        customerName={lead?.customerName || "Customer"}
                        scheduledDate={job.scheduledDate}
                        scheduledTime={job.scheduledTime}
                        serviceAddress={job.serviceAddress}
                        payoutFormatted={formatCurrency(job.cleanerPayoutAmount)}
                      />

                      <form
                        action={respondToJobOfferAction}
                        className="flex-1 flex gap-1.5"
                      >
                        <input type="hidden" name="jobId" value={job.id} />
                        <input type="hidden" name="decision" value="DECLINE" />
                        <input
                          name="declineReason"
                          placeholder="Reason (optional)"
                          className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition cursor-pointer shrink-0"
                        >
                          <XCircle className="w-4 h-4" />
                          Decline
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Active / Pending Jobs */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            My Active &amp; Pending Jobs ({activeJobs.length})
          </h2>

          {/* Mobile Card View (< md) */}
          <div className="md:hidden space-y-3">
            {activeJobs.map((job) => {
              const lead = leadMap.get(job.leadId);
              const stage = normalizeJobStatus(job.status);
              const paidSoFar = paidByJobMap.get(job.id) || 0;
              const remainingBalance = Math.max(
                0,
                Number((job.totalAmount - paidSoFar).toFixed(2))
              );
              const photosForJob = photosByJobMap.get(job.id) || [];
              const hasBefore = photosForJob.some((p) => p.phase === "BEFORE");
              const hasAfter = photosForJob.some((p) => p.phase === "AFTER");
              const photosReady = hasBefore && hasAfter;
              return (
                <div
                  key={job.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                          {job.id}
                        </span>
                        <CleanerJobCardButton
                          compact
                          job={{
                            id: job.id,
                            serviceType: job.serviceType,
                            statusLabel: formatJobStatus(job.status),
                            statusClass: JOB_STATUS_COLORS[job.status] || "",
                            scheduledDate: job.scheduledDate,
                            scheduledTime: job.scheduledTime,
                            serviceAddress: job.serviceAddress,
                            suburb: lead?.serviceArea || null,
                            clientName: lead?.customerName || "Customer",
                            clientPhone: lead?.phone || null,
                            notes: job.notes,
                            totalAmountFormatted: formatCurrency(job.totalAmount),
                            remainingBalanceFormatted: formatCurrency(remainingBalance),
                            hasRemainingBalance: remainingBalance > 0,
                            payoutFormatted: formatCurrency(job.cleanerPayoutAmount),
                          }}
                        />
                      </div>
                      <div className="text-base font-bold text-slate-900 mt-1">
                        {job.serviceType}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-emerald-700">
                        {formatCurrency(job.cleanerPayoutAmount)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {job.scheduledDate} {job.scheduledTime || ""}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <User className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                        {lead?.customerName || "Customer"}
                      </span>
                      {lead?.phone && (
                        <a
                          href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`}
                          className="inline-flex items-center gap-1 text-[#0a6c7a] font-mono font-semibold hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          {lead.phone}
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{job.serviceAddress}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <span>
                      Job Total: <strong>{formatCurrency(job.totalAmount)}</strong>
                    </span>
                    <span>
                      Remaining:{" "}
                      <strong
                        className={
                          remainingBalance > 0
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }
                      >
                        {formatCurrency(remainingBalance)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        JOB_STATUS_COLORS[job.status] || ""
                      }`}
                    >
                      {formatJobStatus(job.status)}
                    </span>

                    {(stage === "BOOKING_CONFIRMED" ||
                      stage === "CLEANER_ASSIGNED" ||
                      stage === "CLEANER_NOTIFIED") && (
                      <form action={cleanerUpdateJobProgressAction}>
                        <input type="hidden" name="jobId" value={job.id} />
                        <input
                          type="hidden"
                          name="status"
                          value="CLEANER_ARRIVED"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Mark Arrived
                        </button>
                      </form>
                    )}

                    {stage === "CLEANER_ARRIVED" &&
                      (hasBefore ? (
                        <form action={cleanerUpdateJobProgressAction}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <input
                            type="hidden"
                            name="status"
                            value="CLEANING_IN_PROGRESS"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Start Cleaning
                          </button>
                        </form>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                          <Lock className="w-3 h-3" />
                          Upload Before Photo to Start
                        </span>
                      ))}
                  </div>

                  {/* Step 1: Before Cleaning Photo (Required at CLEANER_ARRIVED to unlock Start Cleaning)
                      Step 2: After Cleaning Photo (Required at CLEANING_IN_PROGRESS to unlock QR / Payment) */}
                  {(stage === "CLEANER_ARRIVED" ||
                    stage === "CLEANING_IN_PROGRESS" ||
                    photosForJob.length > 0) && (
                    <CleanerJobPhotos
                      jobId={job.id}
                      photos={photosForJob}
                      canUpload={stage === "CLEANING_IN_PROGRESS"}
                      canUploadBefore={
                        stage === "CLEANER_ARRIVED" ||
                        stage === "CLEANING_IN_PROGRESS"
                      }
                      canUploadAfter={stage === "CLEANING_IN_PROGRESS"}
                      canManagePhotos={hasPermission(user, "photos:manage")}
                    />
                  )}

                  {/* Add Extra On-Site Service (auto-priced from website or requests Sales/Admin price) */}
                  <CleanerAddServicePanel
                    jobId={job.id}
                    existingExtras={extrasByJobMap.get(job.id) || []}
                  />

                  {/* Mandatory Payment Verification Gate (locked until After Cleaning photo is uploaded) */}
                  {stage === "CLEANING_IN_PROGRESS" && (
                    <CleanerFinishJobPanel
                      jobId={job.id}
                      remainingBalance={remainingBalance}
                      customerEmail={leadMap.get(job.leadId)?.email || null}
                      photosReady={photosReady}
                      initialLink={latestLinkByJobMap.get(job.id) || null}
                    />
                  )}
                </div>
              );
            })}
            {activeJobs.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-400">
                No active jobs right now.
              </div>
            )}
          </div>

          {/* Desktop Table View (md and up) */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Job ID</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Service & Address</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Update On-Site Progress</th>
                  <th className="px-4 py-3">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeJobs.map((job) => {
                  const lead = leadMap.get(job.leadId);
                  const stage = normalizeJobStatus(job.status);
                  const paidSoFar = paidByJobMap.get(job.id) || 0;
                  const remainingBalance = Math.max(
                    0,
                    Number((job.totalAmount - paidSoFar).toFixed(2))
                  );
                  const photosForJob = photosByJobMap.get(job.id) || [];
                  const hasBefore = photosForJob.some((p) => p.phase === "BEFORE");
                  const hasAfter = photosForJob.some((p) => p.phase === "AFTER");
                  const photosReady = hasBefore && hasAfter;
                  return (
                    <tr key={job.id}>
                      <td className="px-4 py-3 space-y-1.5">
                        <div className="font-mono font-semibold text-indigo-700">
                          {job.id}
                        </div>
                        <CleanerJobCardButton
                          compact
                          job={{
                            id: job.id,
                            serviceType: job.serviceType,
                            statusLabel: formatJobStatus(job.status),
                            statusClass: JOB_STATUS_COLORS[job.status] || "",
                            scheduledDate: job.scheduledDate,
                            scheduledTime: job.scheduledTime,
                            serviceAddress: job.serviceAddress,
                            suburb: lead?.serviceArea || null,
                            clientName: lead?.customerName || "Customer",
                            clientPhone: lead?.phone || null,
                            notes: job.notes,
                            totalAmountFormatted: formatCurrency(job.totalAmount),
                            remainingBalanceFormatted: formatCurrency(remainingBalance),
                            hasRemainingBalance: remainingBalance > 0,
                            payoutFormatted: formatCurrency(job.cleanerPayoutAmount),
                          }}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {job.scheduledDate} {job.scheduledTime || ""}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {job.serviceType}
                        </div>
                        <div className="text-xs font-semibold text-slate-700 mt-0.5">
                          {lead?.customerName || "Customer"}
                          {lead?.phone ? (
                            <>
                              {" "}
                              &bull;{" "}
                              <a
                                href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`}
                                className="font-mono text-[#0a6c7a] hover:underline"
                              >
                                {lead.phone}
                              </a>
                            </>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500">
                          {job.serviceAddress}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Total {formatCurrency(job.totalAmount)} • Remaining{" "}
                          <strong
                            className={
                              remainingBalance > 0
                                ? "text-rose-700"
                                : "text-emerald-700"
                            }
                          >
                            {formatCurrency(remainingBalance)}
                          </strong>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            JOB_STATUS_COLORS[job.status] || ""
                          }`}
                        >
                          {formatJobStatus(job.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(stage === "BOOKING_CONFIRMED" ||
                            stage === "CLEANER_ASSIGNED" ||
                            stage === "CLEANER_NOTIFIED") && (
                            <form action={cleanerUpdateJobProgressAction}>
                              <input type="hidden" name="jobId" value={job.id} />
                              <input
                                type="hidden"
                                name="status"
                                value="CLEANER_ARRIVED"
                              />
                              <button
                                type="submit"
                                className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold rounded cursor-pointer"
                              >
                                Mark Arrived
                              </button>
                            </form>
                          )}
                          {stage === "CLEANER_ARRIVED" && (
                            <div className="space-y-2 w-full max-w-md">
                              <CleanerJobPhotos
                                jobId={job.id}
                                photos={photosForJob}
                                canUpload={false}
                                canUploadBefore={true}
                                canUploadAfter={false}
                                canManagePhotos={hasPermission(
                                  user,
                                  "photos:manage"
                                )}
                              />
                              {hasBefore ? (
                                <form action={cleanerUpdateJobProgressAction}>
                                  <input
                                    type="hidden"
                                    name="jobId"
                                    value={job.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="status"
                                    value="CLEANING_IN_PROGRESS"
                                  />
                                  <button
                                    type="submit"
                                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                                  >
                                    Start Cleaning
                                  </button>
                                </form>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                                  <Lock className="w-3 h-3" />
                                  Upload Before Photo to Start Cleaning
                                </span>
                              )}
                            </div>
                          )}
                          {stage === "CLEANING_IN_PROGRESS" && (
                            <div className="space-y-2 w-full max-w-md">
                              <CleanerJobPhotos
                                jobId={job.id}
                                photos={photosForJob}
                                canUpload={true}
                                canManagePhotos={hasPermission(user, "photos:manage")}
                              />
                              <CleanerFinishJobPanel
                                jobId={job.id}
                                remainingBalance={remainingBalance}
                                customerEmail={
                                  leadMap.get(job.leadId)?.email || null
                                }
                                photosReady={photosReady}
                                initialLink={
                                  latestLinkByJobMap.get(job.id) || null
                                }
                              />
                            </div>
                          )}
                          <div className="w-full max-w-md pt-1">
                            <CleanerAddServicePanel
                              jobId={job.id}
                              existingExtras={extrasByJobMap.get(job.id) || []}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(job.cleanerPayoutAmount)}
                      </td>
                    </tr>
                  );
                })}
                {activeJobs.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-slate-400"
                    >
                      No active jobs right now.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Completed & Closed Jobs (Minimized Summary — No Full Details or Photos) */}
        {completedJobs.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Completed Jobs ({completedJobs.length})
            </h2>
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs divide-y divide-slate-100 overflow-hidden">
              {completedJobs.map((job) => (
                <div
                  key={job.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70 transition"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-[#0a6c7a] bg-[#e9f6f8] px-2 py-0.5 rounded">
                      {job.id}
                    </span>
                    <span className="font-semibold text-slate-900 truncate">
                      {job.serviceType}
                    </span>
                    <span className="text-slate-400">
                      &bull; {job.scheduledDate}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono font-bold text-emerald-700">
                      {formatCurrency(job.cleanerPayoutAmount)}
                    </span>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        JOB_STATUS_COLORS[job.status] || ""
                      }`}
                    >
                      {formatJobStatus(job.status)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recently Declined */}
        {declinedOffers.length > 0 && (
          <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Declined Offers ({declinedOffers.length})
            </div>
            {declinedOffers.map((j) => (
              <div
                key={j.id}
                className="text-xs text-slate-600 flex justify-between"
              >
                <span>
                  <strong className="font-mono">{j.id}</strong> ({j.serviceType}
                  , {j.scheduledDate}) — Reason: {j.cleanerDeclineReason}
                </span>
                <span className="text-slate-400">
                  {formatDateTime(j.cleanerResponseAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
