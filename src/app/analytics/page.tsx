import Link from "next/link";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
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
import { SeoIntelligenceHub } from "@/components/SeoIntelligenceHub";
import { getSydneyTodayIso, normalizeJobStatus } from "@/lib/format";
import { BarChart3, Search } from "lucide-react";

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
  const activeTab = sp.tab === "seo" && canViewSeo ? "seo" : "operations";
  const isDeveloper = user.groups.includes("DEVELOPER");

  const db = await getDb();
  await ensureSeeded(db);

  const [
    allJobs,
    allLeads,
    allWebTasks,
    allUsers,
    allCleaners,
    allUserGroups,
  ] = await Promise.all([
    db.select().from(jobs),
    db.select().from(leads),
    db.select().from(webSeoTasks),
    db.select({ id: users.id, name: users.name }).from(users),
    db.select({ id: cleaners.id, name: cleaners.name }).from(cleaners),
    db.select().from(userGroups),
  ]);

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
        {/* Job-Board-style Pill Tab Switcher */}
        <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5">
          <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
            <Link
              href="/analytics"
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                activeTab === "operations"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              Operations
            </Link>
            {canViewSeo && (
              <Link
                href="/analytics?tab=seo"
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  activeTab === "seo"
                    ? "bg-[#0a6c7a] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Search className="w-4 h-4 shrink-0" />
                SEO &amp; Search
              </Link>
            )}
          </div>
        </div>

        {activeTab === "seo" ? (
          <SeoIntelligenceHub returnPath="/analytics?tab=seo" />
        ) : (
          <AnalyticsDashboard items={items} generatedAtIso={nowIso} />
        )}
      </div>
    </AppShell>
  );
}
