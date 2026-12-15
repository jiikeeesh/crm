import { desc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { cleaners, jobs, leads, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import {
  cleanerUpdateJobProgressAction,
  respondToJobOfferAction,
} from "@/actions/jobs";
import {
  formatCurrency,
  formatDateTime,
  formatJobStatus,
  JOB_STATUS_COLORS,
  normalizeJobStatus,
} from "@/lib/format";
import {
  CheckCircle2,
  XCircle,
  MapPin,
  Calendar,
  Clock,
  Sparkles,
} from "lucide-react";

export default async function CleanerPortalPage() {
  const user = await requirePagePermission("cleaner:portal");
  const db = await getDb();
  await ensureSeeded(db);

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

  const pendingOffers = myJobs.filter(
    (j) =>
      myCleaner &&
      j.offeredCleanerId === myCleaner.id &&
      j.offerStatus === "PENDING_CLEANER"
  );

  const acceptedJobs = myJobs.filter(
    (j) => myCleaner && j.cleanerId === myCleaner.id
  );

  const declinedOffers = myJobs.filter(
    (j) =>
      myCleaner &&
      j.offeredCleanerId === myCleaner.id &&
      j.offerStatus === "DECLINED"
  );

  return (
    <AppShell user={user} activePath="/cleaner">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-teal-600" />
              Cleaner Job Portal
            </h1>
            <p className="text-sm text-slate-500">
              {myCleaner
                ? `${myCleaner.name} (${myCleaner.id}) • ${myCleaner.serviceAreas} • ${myCleaner.availability}`
                : "No cleaner profile is linked to this account. Sign in as a CLEANER account (e.g. cleaner1@squeakykleaners.com)."}
            </p>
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
                return (
                  <div
                    key={job.id}
                    className="bg-white border-2 border-indigo-200 rounded-xl p-5 shadow-sm space-y-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                          {job.id}
                        </span>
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
                      <form action={respondToJobOfferAction} className="flex-1">
                        <input type="hidden" name="jobId" value={job.id} />
                        <input type="hidden" name="decision" value="ACCEPT" />
                        <button
                          type="submit"
                          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Accept Job
                        </button>
                      </form>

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

        {/* Accepted / Assigned Jobs */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            My Accepted & Assigned Jobs ({acceptedJobs.length})
          </h2>

          {/* Mobile Card View (< md) */}
          <div className="md:hidden space-y-3">
            {acceptedJobs.map((job) => {
              const stage = normalizeJobStatus(job.status);
              return (
                <div
                  key={job.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {job.id}
                      </span>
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

                  <div className="text-xs text-slate-600 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{job.serviceAddress}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        JOB_STATUS_COLORS[job.status] || ""
                      }`}
                    >
                      {formatJobStatus(job.status)}
                    </span>

                    <div>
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
                      {stage === "CLEANER_ARRIVED" && (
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
                      )}
                      {stage === "CLEANING_IN_PROGRESS" && (
                        <form action={cleanerUpdateJobProgressAction}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <input
                            type="hidden"
                            name="status"
                            value="JOB_COMPLETED"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        </form>
                      )}
                      {(stage === "JOB_COMPLETED" ||
                        stage === "FINAL_PAYMENT_CHECKED" ||
                        stage === "JOB_CLOSED") && (
                        <span className="text-xs text-slate-400">
                          Awaiting office / closed
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {acceptedJobs.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-400">
                No assigned jobs yet.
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
                {acceptedJobs.map((job) => {
                  const stage = normalizeJobStatus(job.status);
                  return (
                    <tr key={job.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                        {job.id}
                      </td>
                      <td className="px-4 py-3">
                        {job.scheduledDate} {job.scheduledTime || ""}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {job.serviceType}
                        </div>
                        <div className="text-xs text-slate-500">
                          {job.serviceAddress}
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
                            <form action={cleanerUpdateJobProgressAction}>
                              <input type="hidden" name="jobId" value={job.id} />
                              <input
                                type="hidden"
                                name="status"
                                value="CLEANING_IN_PROGRESS"
                              />
                              <button
                                type="submit"
                                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded cursor-pointer"
                              >
                                Start Cleaning
                              </button>
                            </form>
                          )}
                          {stage === "CLEANING_IN_PROGRESS" && (
                            <form action={cleanerUpdateJobProgressAction}>
                              <input type="hidden" name="jobId" value={job.id} />
                              <input
                                type="hidden"
                                name="status"
                                value="JOB_COMPLETED"
                              />
                              <button
                                type="submit"
                                className="px-2.5 py-1 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded cursor-pointer"
                              >
                                Mark Completed
                              </button>
                            </form>
                          )}
                          {(stage === "JOB_COMPLETED" ||
                            stage === "FINAL_PAYMENT_CHECKED" ||
                            stage === "JOB_CLOSED") && (
                            <span className="text-xs text-slate-400">
                              Awaiting office / closed
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-700">
                        {formatCurrency(job.cleanerPayoutAmount)}
                      </td>
                    </tr>
                  );
                })}
                {acceptedJobs.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-slate-400"
                    >
                      No assigned jobs yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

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
