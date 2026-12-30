import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
  jobReviews,
  jobs,
  leads,
  userGroups,
  users,
  webSeoTasks,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  AnalyticsDashboard,
  type AnalyticsItem,
  type AnalyticsStatus,
} from "@/components/AnalyticsDashboard";
import {
  AnalyticsReviewsHub,
  type AnalyticsReviewItem,
} from "@/components/AnalyticsReviewsHub";
import { SeoIntelligenceHub } from "@/components/SeoIntelligenceHub";
import { CrmCalendarView } from "@/components/CrmCalendarView";
import { loadRoleScopedCalendarData } from "@/lib/calendar-data";
import { getAppBaseUrl } from "@/lib/app-url";
import { getSydneyTodayIso, normalizeJobStatus } from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import { BarChart3, Calendar, Search, Star } from "lucide-react";

export const dynamic = "force-dynamic";

function daysBetween(earlierIso: string, laterIso: string): number {
  const a = new Date(earlierIso).getTime();
  const b = new Date(laterIso).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / (1000 * 60 * 60 * 24)));
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requirePagePermission("analytics:view");
  const sp = await searchParams;
  const canViewSeo =
    hasPermission(user, "seo:hub") ||
    hasPermission(user, "seo:search_console");
  const canViewCalendar = hasPermission(user, "calendar:view");
  const activeTab =
    sp.tab === "seo" && canViewSeo
      ? "seo"
      : sp.tab === "calendar" && canViewCalendar
        ? "calendar"
        : sp.tab === "reviews"
          ? "reviews"
          : "operations";
  const isDeveloper = user.groups.includes("DEVELOPER");
  const canApproveReviews =
    hasPermission(user, "jobs:manage") ||
    hasPermission(user, "admin:manage") ||
    hasPermission(user, "dashboard:management");

  const db = await getDb();
  await ensureSeeded(db);
  const [formatDateTime, appBaseUrl] = await Promise.all([
    getDateTimeFormatter(),
    getAppBaseUrl(),
  ]);

  const calendarBundle =
    activeTab === "calendar"
      ? await loadRoleScopedCalendarData(db, user)
      : null;

  const [
    allJobs,
    allLeads,
    allWebTasks,
    allUsers,
    allCleaners,
    allUserGroups,
    allJobReviews,
  ] = await Promise.all([
    db.select().from(jobs),
    db.select().from(leads),
    db.select().from(webSeoTasks),
    db.select({ id: users.id, name: users.name }).from(users),
    db.select({ id: cleaners.id, name: cleaners.name }).from(cleaners),
    db.select().from(userGroups),
    db.select().from(jobReviews).orderBy(desc(jobReviews.createdAt)),
  ]);

  const pendingReviewsCount = allJobReviews.filter(
    (r) => r.status === "SUBMITTED"
  ).length;

  const serializedReviews: AnalyticsReviewItem[] = allJobReviews.map((r) => ({
    id: r.id,
    jobId: r.jobId,
    leadId: r.leadId,
    token: r.token,
    customerName: r.customerName,
    customerEmail: r.customerEmail,
    customerPhone: r.customerPhone,
    serviceType: r.serviceType,
    rating: r.rating,
    comment: r.comment,
    status: r.status,
    submittedAt: r.submittedAt,
    reviewedAt: r.reviewedAt,
    googleLinkSentAt: r.googleLinkSentAt,
    createdAt: r.createdAt,
    createdAtFormatted: formatDateTime(r.createdAt),
    submittedAtFormatted: r.submittedAt ? formatDateTime(r.submittedAt) : null,
  }));

  const devUserIds = new Set(
    allUserGroups
      .filter((ug) => ug.groupId === "DEVELOPER")
      .map((ug) => ug.userId)
  );

  const userNameMap = new Map(
    allUsers.map((u) => [
      u.id,
      !isDeveloper && devUserIds.has(u.id) ? "System Admin" : u.name,
    ])
  );
  const cleanerNameMap = new Map(allCleaners.map((c) => [c.id, c.name]));
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const todayStr = getSydneyTodayIso(nowDate);

  const items: AnalyticsItem[] = [];

  // 1. Cleaning Jobs
  for (const job of allJobs) {
    const stage = normalizeJobStatus(job.status);
    const isCompleted =
      stage === "JOB_COMPLETED" ||
      stage === "FINAL_PAYMENT_CHECKED" ||
      stage === "JOB_CLOSED";
    const isInProgress =
      stage === "CLEANER_ASSIGNED" ||
      stage === "CLEANER_ARRIVED" ||
      stage === "CLEANING_IN_PROGRESS";
    const dueStr = job.scheduledDate || null;
    const isOverdue = Boolean(!isCompleted && dueStr && dueStr < todayStr);
    const status: AnalyticsStatus = isCompleted
      ? "COMPLETED"
      : isOverdue
        ? "OVERDUE"
        : isInProgress
          ? "IN_PROGRESS"
          : "PENDING";

    const completedAt = isCompleted ? job.updatedAt : null;
    let finishedOnTime: boolean | null = null;
    if (isCompleted && dueStr && completedAt) {
      finishedOnTime = completedAt.slice(0, 10) <= dueStr;
    }

    const lead = leadMap.get(job.leadId);
    const cleanerName = job.cleanerId
      ? cleanerNameMap.get(job.cleanerId) || "Cleaner"
      : "Unassigned";

    items.push({
      id: `job-${job.id}`,
      title: `${job.id} — ${lead?.customerName || job.serviceType}`,
      href: `/jobs/${job.id}`,
      department: "Cleaning Operations",
      category: job.serviceType || "Cleaning",
      assigneeName: cleanerName,
      status,
      createdAt: job.createdAt,
      completedAt,
      dueDate: dueStr,
      finishedOnTime,
      lateDays: isOverdue && dueStr ? daysBetween(dueStr, todayStr) : 0,
    });
  }

  // 2. Sales & Leads
  for (const lead of allLeads) {
    if (lead.status === "LOST") continue;
    const isCompleted = lead.status === "BOOKED";
    const isInProgress =
      lead.status === "CONTACTED" ||
      lead.status === "FOLLOW_UP" ||
      lead.status === "QUOTED" ||
      lead.status === "DEPOSIT_PENDING";
    const dueIso = lead.nextFollowUpAt || lead.preferredDate || null;
    const isOverdue = Boolean(
      !isCompleted &&
        lead.nextFollowUpAt &&
        new Date(lead.nextFollowUpAt).getTime() < nowDate.getTime()
    );
    const status: AnalyticsStatus = isCompleted
      ? "COMPLETED"
      : isOverdue
        ? "OVERDUE"
        : isInProgress
          ? "IN_PROGRESS"
          : "PENDING";

    const completedAt = isCompleted
      ? lead.depositVerifiedAt || lead.updatedAt
      : null;
    let finishedOnTime: boolean | null = null;
    if (isCompleted && dueIso && completedAt) {
      finishedOnTime =
        new Date(completedAt).getTime() <= new Date(dueIso).getTime();
    }

    items.push({
      id: `lead-${lead.id}`,
      title: `${lead.customerName} (${lead.serviceType})`,
      href: `/leads/${lead.id}`,
      department: "Sales & Leads",
      category: lead.leadSource || "Sales Team",
      assigneeName: userNameMap.get(lead.leadOwnerId) || "Sales Rep",
      status,
      createdAt: lead.createdAt,
      completedAt,
      dueDate: dueIso,
      finishedOnTime,
      lateDays:
        isOverdue && lead.nextFollowUpAt
          ? Math.max(1, daysBetween(lead.nextFollowUpAt, nowIso))
          : 0,
    });
  }

  // 3. Websites & SEO Tasks
  for (const task of allWebTasks) {
    const isCompleted = task.status === "COMPLETED";
    const isInProgress =
      task.status === "IN_PROGRESS" || task.status === "REVIEW";
    const dueStr = task.dueDate || null;
    const isOverdue = Boolean(!isCompleted && dueStr && dueStr < todayStr);
    const status: AnalyticsStatus = isCompleted
      ? "COMPLETED"
      : isOverdue
        ? "OVERDUE"
        : isInProgress
          ? "IN_PROGRESS"
          : "PENDING";

    const completedAt = isCompleted ? task.updatedAt : null;
    let finishedOnTime: boolean | null = null;
    if (isCompleted && dueStr && completedAt) {
      finishedOnTime = completedAt.slice(0, 10) <= dueStr;
    }

    items.push({
      id: `web-${task.id}`,
      title: task.title,
      href: "/websites-seo",
      department: "Websites & SEO",
      category: task.category || "Website",
      assigneeName: task.assignedToId
        ? userNameMap.get(task.assignedToId) || "Design Team"
        : "Unassigned",
      status,
      createdAt: task.createdAt,
      completedAt,
      dueDate: dueStr,
      finishedOnTime,
      lateDays: isOverdue && dueStr ? daysBetween(dueStr, todayStr) : 0,
    });
  }

  return (
    <AppShell user={user} activePath="/analytics">
      <div className="space-y-6">
        {/* Job-Board-style Pill Tab Switcher (fits cleanly on 360px+ phones with zero clipping) */}
        <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5">
          <div className="inline-flex w-full sm:w-auto flex-nowrap items-center justify-between sm:justify-start gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
            <Link
              href="/analytics"
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                activeTab === "operations"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Operations</span>
            </Link>
            {canViewCalendar && (
              <Link
                href="/analytics?tab=calendar"
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "calendar"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="sm:hidden">Calendar</span>
                <span className="hidden sm:inline">Calendar &amp; Schedule</span>
              </Link>
            )}
            {canViewSeo && (
              <Link
                href="/analytics?tab=seo"
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "seo"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="sm:hidden">SEO</span>
                <span className="hidden sm:inline">SEO &amp; Search</span>
              </Link>
            )}
            <Link
              href="/analytics?tab=reviews"
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                activeTab === "reviews"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Star className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Reviews</span>
              {pendingReviewsCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    activeTab === "reviews"
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {pendingReviewsCount}
                </span>
              )}
            </Link>
          </div>
        </div>

        {activeTab === "seo" ? (
          <SeoIntelligenceHub returnPath="/analytics?tab=seo" />
        ) : activeTab === "reviews" ? (
          <AnalyticsReviewsHub
            reviews={serializedReviews}
            canApprove={canApproveReviews}
            canDelete={
              hasPermission(user, "records:delete") ||
              hasPermission(user, "admin:manage") ||
              user.groups.includes("OWNER") ||
              isDeveloper
            }
            appBaseUrl={appBaseUrl}
          />
        ) : activeTab === "calendar" && calendarBundle ? (
          <div className="space-y-5">
            {/* Schedule Analytics & Workload Summary */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-[#0a6c7a]" />
                    Schedule Analytics &amp; Workload Summary
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live breakdown across Jobs, Leads, Follow-Ups &amp; Design
                    tasks.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Scheduled Today
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {calendarBundle.summary.todayCount}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#f3f8f8] border border-[#cde0e3]">
                  <div className="text-[11px] font-semibold text-[#0a6c7a]">
                    Next 7 Days (Jobs)
                  </div>
                  <div className="text-2xl font-bold text-[#07222b] mt-1">
                    {calendarBundle.summary.next7DaysCount}{" "}
                    <span className="text-xs font-semibold text-[#0a6c7a]">
                      ({calendarBundle.summary.next7DaysJobs} jobs)
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    7-Day Scheduled Revenue
                  </div>
                  <div className="text-xl font-bold text-emerald-900 mt-1">
                    A$
                    {calendarBundle.summary.next7DaysRevenue.toLocaleString(
                      "en-AU",
                      { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                    )}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                  <div className="text-[11px] font-semibold text-amber-800">
                    Unassigned Upcoming Jobs
                  </div>
                  <div className="text-2xl font-bold text-amber-900 mt-1">
                    {calendarBundle.summary.unassignedUpcomingJobs}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                  <div className="text-[11px] font-semibold text-rose-700">
                    Overdue Items
                  </div>
                  <div className="text-2xl font-bold text-rose-900 mt-1">
                    {calendarBundle.summary.overdueCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Jobs: <strong>{calendarBundle.summary.countsByType.JOB}</strong>
                  </span>
                  <span>
                    Leads: <strong>{calendarBundle.summary.countsByType.LEAD}</strong>
                  </span>
                  <span>
                    Follow-Ups:{" "}
                    <strong>{calendarBundle.summary.countsByType.FOLLOW_UP}</strong>
                  </span>
                  <span>
                    Design Tasks:{" "}
                    <strong>{calendarBundle.summary.countsByType.DESIGN}</strong>
                  </span>
                </div>
                {calendarBundle.summary.busiestDay && (
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                    Busiest Day (Next 7d): {calendarBundle.summary.busiestDay.date} (
                    {calendarBundle.summary.busiestDay.count} items)
                  </span>
                )}
              </div>
            </div>

            <CrmCalendarView
              events={calendarBundle.events}
              todayIso={calendarBundle.summary.todayIso}
              allowedTypes={calendarBundle.allowedTypes}
              scopeLabel={calendarBundle.scopeLabel}
            />
          </div>
        ) : (
          <AnalyticsDashboard items={items} generatedAtIso={nowIso} />
        )}
      </div>
    </AppShell>
  );
}
