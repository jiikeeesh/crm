import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
  jobDispatchRequests,
  jobs,
  leads,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { StaffMailPanel } from "@/components/StaffMailPanel";
import {
  rejectDispatchRequestAction,
  sendJobOfferToCleanerAction,
} from "@/actions/jobs";
import {
  formatCurrency,
  formatJobStatus,
  JOB_STATUS_COLORS,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Bell,
  AlertCircle,
  Send,
  CheckCircle2,
  XCircle,
  Briefcase,
  FileSpreadsheet,
  Globe,
  Mail,
  PhoneCall,
  Users,
} from "lucide-react";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; filter?: string }>;
}) {
  const user = await requirePagePermission("jobs:read");
  const sp = await searchParams;
  const canReadLeads = hasPermission(user, "leads:read");
  const filterUnassigned = sp.filter === "unassigned";
  const canDispatch = hasPermission(user, "jobs:dispatch");
  const canViewCalls = hasPermission(user, "ringotel:call_alerts");
  const canManageWebSeo = hasPermission(user, "websites_seo:manage");
  const isDeveloper = user.groups.includes("DEVELOPER");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");
  const canManageSubscriptions = hasPermission(user, "subscriptions:manage");
  const isStaffMailTab = canUseStaffMail && sp.tab === "staff-mail";
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [
    rawJobs,
    allLeads,
    allCleaners,
    pendingRequests,
    allUsers,
    allUserGroups,
  ] = await Promise.all([
    db.select().from(jobs).orderBy(desc(jobs.updatedAt)),
    db.select().from(leads),
    db.select().from(cleaners),
    db
      .select()
      .from(jobDispatchRequests)
      .where(eq(jobDispatchRequests.status, "PENDING"))
      .orderBy(desc(jobDispatchRequests.createdAt)),
    db.select().from(users),
    db.select().from(userGroups),
  ]);

  const allJobs = filterUnassigned
    ? rawJobs.filter((j) => !j.cleanerId && j.status !== "JOB_CLOSED")
    : rawJobs;

  const rolesByUser = new Map<string, string[]>();
  for (const ug of allUserGroups) {
    const arr = rolesByUser.get(ug.userId) || [];
    arr.push(ug.groupId);
    rolesByUser.set(ug.userId, arr);
  }

  const visibleStaffPool = allUsers.filter((u) => {
    const uRoles = rolesByUser.get(u.id) || [];
    if (!isDeveloper && uRoles.includes("DEVELOPER")) return false;
    return true;
  });

  const eligibleStaff = visibleStaffPool
    .filter(
      (u) =>
        u.isActive &&
        !u.mustChangePassword &&
        Boolean((u.email || "").trim().includes("@"))
    )
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      staffCode: u.staffCode,
      roles: rolesByUser.get(u.id) || [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const excludedInactiveCount = visibleStaffPool.filter(
    (u) => !u.isActive
  ).length;
  const excludedPendingPasswordCount = visibleStaffPool.filter(
    (u) => u.isActive && u.mustChangePassword
  ).length;

  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c]));
  const userById = new Map(allUsers.map((u) => [u.id, u]));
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
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const jobMap = new Map(allJobs.map((j) => [j.id, j]));

  return (
    <AppShell user={user} activePath="/jobs">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              {isStaffMailTab ? (
                <>
                  <Mail className="w-6 h-6 text-[#0a6c7a] shrink-0" />
                  Staff Mail Broadcast
                </>
              ) : (
                <>
                  <Briefcase className="w-6 h-6 text-[#0a6c7a] shrink-0" />
                  Job Board &amp; Dispatch
                </>
              )}
            </h1>
            <p className="text-sm text-slate-500">
              {isStaffMailTab
                ? "Admin & Developer broadcast mailer. Emails go out from no-reply@squeakycrm.com only to active employees who have changed their temporary password."
                : "Sales Reps can request dispatch from a Manager/Owner. Owners & Managers send job offers to Cleaners, who Accept or Decline in the Cleaner Portal."}
            </p>
          </div>
          {(canReadLeads || canManageWebSeo || canUseStaffMail) && (
            <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5 self-start sm:self-center">
              <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              {canReadLeads && (
                <Link
                  href="/leads"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  Leads
                </Link>
              )}
              <Link
                href="/jobs"
                prefetch={true}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                  !isStaffMailTab
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Briefcase className="w-4 h-4" />
                Jobs
              </Link>
              {canViewCalls && (
                <Link
                  href="/calls"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <PhoneCall className="w-4 h-4" />
                  Calls
                </Link>
              )}
              {canManageWebSeo && (
                <Link
                  href="/websites-seo"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Globe className="w-4 h-4" />
                  Design
                </Link>
              )}
              {canUseStaffMail && (
                <Link
                  href="/jobs?tab=staff-mail"
                  prefetch={true}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                    isStaffMailTab
                      ? "bg-[#0a6c7a] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  <Mail className="w-4 h-4" />
                  Mail
                </Link>
              )}
              {canManageSubscriptions && (
                <Link
                  href="/records"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Subscriptions
                </Link>
              )}
              </div>
            </div>
          )}
        </div>

        {isStaffMailTab ? (
          <StaffMailPanel
            eligibleStaff={eligibleStaff}
            excludedInactiveCount={excludedInactiveCount}
            excludedPendingPasswordCount={excludedPendingPasswordCount}
            isDeveloper={isDeveloper}
          />
        ) : (
          <>
            {filterUnassigned && (
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                <span className="font-semibold">
                  Showing Unassigned Jobs Only ({allJobs.length})
                </span>
                <Link
                  href="/jobs"
                  className="font-bold text-rose-700 hover:underline"
                >
                  Show All Jobs &times;
                </Link>
              </div>
            )}

        {/* Pending Sales Rep Dispatch Requests (visible to Owner/Manager) */}
        {canDispatch && pendingRequests.length > 0 && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
              <Send className="w-4 h-4 text-indigo-600" />
              Sales Rep Dispatch Requests ({pendingRequests.length})
            </div>
            <div className="space-y-2.5">
              {pendingRequests.map((req) => {
                const job = jobMap.get(req.jobId);
                const lead = job ? leadMap.get(job.leadId) : null;
                return (
                  <div
                    key={req.id}
                    className="bg-white border border-indigo-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">
                        <span className="font-mono text-indigo-700 mr-2">
                          {req.id}
                        </span>
                        <Link
                          href={`/jobs/${req.jobId}`}
                          className="hover:underline"
                        >
                          {req.jobId}
                        </Link>{" "}
                        — {lead?.customerName} ({job?.serviceType})
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 break-words">
                        Requested by{" "}
                        <strong>{userMap.get(req.requestedById)}</strong> •{" "}
                        {formatDateTime(req.createdAt)}
                        {req.notes ? ` • Note: "${req.notes}"` : ""}
                      </div>
                    </div>

                    <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                      <form
                        action={sendJobOfferToCleanerAction}
                        className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-2 min-w-0"
                      >
                        <input type="hidden" name="jobId" value={req.jobId} />
                        <input type="hidden" name="requestId" value={req.id} />
                        <select
                          name="cleanerId"
                          required
                          defaultValue={req.preferredCleanerId || ""}
                          className="w-full sm:max-w-[260px] min-w-0 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">Select Cleaner...</option>
                          {activeCleaners.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.serviceAreas})
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Job to Cleaner
                        </button>
                      </form>

                      <form
                        action={rejectDispatchRequestAction}
                        className="w-full sm:w-auto"
                      >
                        <input type="hidden" name="requestId" value={req.id} />
                        <button
                          type="submit"
                          className="w-full sm:w-auto px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Mobile Card View (< md) */}
        <div className="md:hidden space-y-3">
          {allJobs.map((job) => {
            const lead = leadMap.get(job.leadId);
            const cleaner = job.cleanerId ? cleanerMap.get(job.cleanerId) : null;
            const offeredCleaner = job.offeredCleanerId
              ? cleanerMap.get(job.offeredCleanerId)
              : null;
            return (
              <Link
                key={job.id}
                href={`/jobs/${job.id}`}
                className="block bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3 active:bg-slate-50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {job.id}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {job.leadId}
                      </span>
                    </div>
                    <div className="text-base font-bold text-slate-900 mt-1">
                      {lead?.customerName || "Unknown"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-slate-900">
                      {formatCurrency(job.totalAmount)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {job.scheduledDate} {job.scheduledTime || ""}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-600">
                  <div className="font-medium text-slate-800">
                    {job.serviceType}
                  </div>
                  <div className="text-slate-500">{job.serviceAddress}</div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      JOB_STATUS_COLORS[job.status] || ""
                    }`}
                  >
                    {formatJobStatus(job.status)}
                  </span>
                  <span
                    className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                    }`}
                  >
                    {job.paymentStatus.replaceAll("_", " ")}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 text-xs">
                  {cleaner ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        Cleaner: {cleaner.name}
                      </span>
                      {job.offerStatus === "ACCEPTED" && (
                        <span className="text-[11px] text-emerald-700 font-semibold">
                          Accepted
                        </span>
                      )}
                    </div>
                  ) : job.offerStatus === "PENDING_CLEANER" ? (
                    <span className="text-amber-800 font-semibold">
                      Offer sent to {offeredCleaner?.name} (Awaiting response)
                    </span>
                  ) : job.offerStatus === "DECLINED" ? (
                    <span className="text-rose-700 font-semibold">
                      Declined by {offeredCleaner?.name}
                    </span>
                  ) : (
                    <span className="text-rose-700 font-semibold">
                      Unassigned — tap to dispatch
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
          {allJobs.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-400">
              No confirmed jobs yet. Verify a $100 deposit on a lead to generate
              a job.
            </div>
          )}
        </div>

        {/* Desktop Table View (md and up) */}
        <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Job ID</th>
                <th className="px-4 py-3">Customer & Lead</th>
                <th className="px-4 py-3">Schedule & Service</th>
                <th className="px-4 py-3">Cleaner & Offer Status</th>
                <th className="px-4 py-3">Job Lifecycle</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allJobs.map((job) => {
                const lead = leadMap.get(job.leadId);
                const cleaner = job.cleanerId
                  ? cleanerMap.get(job.cleanerId)
                  : null;
                const offeredCleaner = job.offeredCleanerId
                  ? cleanerMap.get(job.offeredCleanerId)
                  : null;
                return (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                      <Link href={`/jobs/${job.id}`} className="hover:underline">
                        {job.id}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {lead?.customerName || "Unknown"}
                      </div>
                      <Link
                        href={`/leads/${job.leadId}`}
                        className="text-xs font-mono text-slate-500 hover:text-indigo-600"
                      >
                        {job.leadId}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {job.scheduledDate} {job.scheduledTime || ""}
                      </div>
                      <div className="text-xs text-slate-500">
                        {job.serviceType} • {job.serviceAddress}
                      </div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {cleaner ? (
                        <div>
                          <div className="font-medium text-slate-900">
                            {cleaner.name}
                          </div>
                          {job.offerStatus === "ACCEPTED" && (
                            <div className="text-[11px] text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Accepted by cleaner
                            </div>
                          )}
                          {job.cleanerNotifiedAt && (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1">
                              <Bell className="w-3 h-3" />
                              Notified ({job.cleanerNotificationChannel})
                            </div>
                          )}
                        </div>
                      ) : job.offerStatus === "PENDING_CLEANER" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                          Offer sent to {offeredCleaner?.name} (Awaiting response)
                        </span>
                      ) : job.offerStatus === "DECLINED" ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                            <XCircle className="w-3 h-3" />
                            Declined by {offeredCleaner?.name}
                          </span>
                          {job.cleanerDeclineReason && (
                            <div className="text-[11px] text-rose-700 mt-0.5">
                              “{job.cleanerDeclineReason}”
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                          <AlertCircle className="w-3 h-3" />
                          Unassigned
                        </span>
                      )}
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
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                        }`}
                      >
                        {job.paymentStatus.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatCurrency(job.totalAmount)}
                    </td>
                  </tr>
                );
              })}
              {allJobs.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No confirmed jobs yet. Verify a $100 deposit on a lead to
                    generate a job.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
