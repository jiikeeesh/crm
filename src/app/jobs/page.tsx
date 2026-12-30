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
  JobsDirectoryClient,
  type JobDirectoryRow,
} from "@/components/JobsDirectoryClient";
import {
  rejectDispatchRequestAction,
  sendJobOfferToCleanerAction,
} from "@/actions/jobs";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Send,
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

  const jobDirectoryRows: JobDirectoryRow[] = rawJobs.map((job) => {
    const lead = leadMap.get(job.leadId);
    const cleaner = job.cleanerId ? cleanerMap.get(job.cleanerId) : null;
    const offeredCleaner = job.offeredCleanerId
      ? cleanerMap.get(job.offeredCleanerId)
      : null;
    return {
      id: job.id,
      leadId: job.leadId,
      customerName: lead?.customerName || "Unknown",
      serviceType: job.serviceType,
      serviceAddress: job.serviceAddress,
      scheduledDate: job.scheduledDate,
      scheduledTime: job.scheduledTime,
      status: job.status,
      paymentStatus: job.paymentStatus,
      totalAmount: job.totalAmount,
      cleanerName: cleaner?.name || null,
      offeredCleanerName: offeredCleaner?.name || null,
      offerStatus: job.offerStatus,
    };
  });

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
                        â€” {lead?.customerName} ({job?.serviceType})
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 break-words">
                        Requested by{" "}
                        <strong>{userMap.get(req.requestedById)}</strong> â€¢{" "}
                        {formatDateTime(req.createdAt)}
                        {req.notes ? ` â€¢ Note: "${req.notes}"` : ""}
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

        <JobsDirectoryClient jobs={jobDirectoryRows} initialFilter={filterUnassigned ? "UNASSIGNED" : "ALL"} />
          </>
        )}
      </div>
    </AppShell>
  );
}
