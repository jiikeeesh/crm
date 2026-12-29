import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { cleaners, jobs, leads, users, webSeoTasks } from "@/db/schema";
import { hasPermission, type AuthUser } from "@/lib/rbac";
import { getSydneyTodayIso, normalizeJobStatus } from "@/lib/format";

export type CalendarEventType = "JOB" | "LEAD" | "FOLLOW_UP" | "DESIGN";

export interface CalendarEventItem {
  id: string;
  type: CalendarEventType;
  date: string; // YYYY-MM-DD
  time?: string | null;
  title: string;
  subtitle: string;
  status: string;
  href: string;
  assigneeName?: string | null;
  amount?: number | null;
  amountLabel?: string | null;
  isOverdue?: boolean;
  isUnassigned?: boolean;
}

export interface CalendarAnalyticsSummary {
  todayIso: string;
  todayCount: number;
  next7DaysCount: number;
  next7DaysJobs: number;
  next7DaysRevenue: number;
  overdueCount: number;
  unassignedUpcomingJobs: number;
  busiestDay: { date: string; count: number } | null;
  countsByType: Record<CalendarEventType, number>;
}

function toIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
}

function extractTime(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 5);
  if (trimmed.includes("T") && trimmed.length >= 16) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleTimeString("en-AU", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Australia/Sydney",
      });
    }
  }
  return null;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Loads strictly role-scoped calendar events:
 * - Developer / Owner / Manager (`dashboard:management`): ALL Leads, Jobs & Design tasks
 * - Sales Rep: ONLY Leads where they are Owner / Converter / Assistant + linked Jobs
 * - Design: ONLY Design & Web tasks assigned to them
 * - Cleaner: ONLY Jobs assigned or offered to them
 */
export async function loadRoleScopedCalendarData(
  db: Database,
  user: AuthUser
): Promise<{
  events: CalendarEventItem[];
  summary: CalendarAnalyticsSummary;
  scopeLabel: string;
  allowedTypes: CalendarEventType[];
  isManagement: boolean;
}> {
  const isManagement =
    hasPermission(user, "dashboard:management") ||
    user.groups.includes("DEVELOPER") ||
    user.groups.includes("OWNER") ||
    user.groups.includes("MANAGER");
  const isSales = !isManagement && user.groups.includes("SALES_REP");
  const isDesign = !isManagement && user.groups.includes("DESIGN");
  const isCleaner = !isManagement && user.groups.includes("CLEANER");

  const todayIso = getSydneyTodayIso();
  const next7Iso = addDaysIso(todayIso, 7);

  const [allLeads, allJobs, allTasks, allUsers, allCleaners] = await Promise.all([
    isManagement || isSales ? db.select().from(leads) : Promise.resolve([]),
    isManagement || isSales || isCleaner
      ? db.select().from(jobs)
      : Promise.resolve([]),
    isManagement || isDesign
      ? db.select().from(webSeoTasks)
      : Promise.resolve([]),
    db.select({ id: users.id, name: users.name }).from(users),
    isManagement || isCleaner
      ? db.select().from(cleaners)
      : Promise.resolve([]),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c.name]));
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));

  const myCleaner = isCleaner
    ? allCleaners.find(
        (c) =>
          c.userId === user.id ||
          (c.email && c.email.toLowerCase() === user.email.toLowerCase())
      ) || null
    : null;

  // If a cleaner needs customer names for their assigned jobs, fetch only linked leads
  const cleanerLeadNameMap = new Map<string, string>();
  if (isCleaner && myCleaner) {
    const myJobsForLeads = allJobs.filter(
      (j) => j.cleanerId === myCleaner.id || j.offeredCleanerId === myCleaner.id
    );
    for (const j of myJobsForLeads) {
      if (!cleanerLeadNameMap.has(j.leadId)) {
        const lRow = (
          await db
            .select({ id: leads.id, customerName: leads.customerName })
            .from(leads)
            .where(eq(leads.id, j.leadId))
            .limit(1)
        )[0];
        if (lRow) cleanerLeadNameMap.set(lRow.id, lRow.customerName);
      }
    }
  }

  const events: CalendarEventItem[] = [];
  const allowedTypesSet = new Set<CalendarEventType>();

  // 1. LEADS & FOLLOW-UPS (Management = all; Sales = included only)
  const scopedLeads = isManagement
    ? allLeads
    : isSales
      ? allLeads.filter(
          (l) =>
            l.leadOwnerId === user.id ||
            l.convertedById === user.id ||
            l.assistedById === user.id
        )
      : [];

  const scopedLeadIds = new Set(scopedLeads.map((l) => l.id));

  if (isManagement || isSales) {
    allowedTypesSet.add("LEAD");
    allowedTypesSet.add("FOLLOW_UP");
    allowedTypesSet.add("JOB");
  }

  for (const l of scopedLeads) {
    const ownerName = userMap.get(l.leadOwnerId) || "Sales";
    const prefDate = toIsoDate(l.preferredDate);
    if (prefDate && l.status !== "LOST") {
      events.push({
        id: `lead-pref-${l.id}`,
        type: "LEAD",
        date: prefDate,
        title: `${l.customerName} — ${l.serviceType}`,
        subtitle: `${l.id} • ${l.serviceArea}`,
        status: l.status,
        href: `/leads/${l.id}`,
        assigneeName: ownerName,
        amount: l.quotedAmount > 0 ? l.quotedAmount : null,
        amountLabel: l.quotedAmount > 0 ? "Quote (incl. GST)" : null,
        isOverdue: l.status !== "BOOKED" && prefDate < todayIso,
      });
    }

    const followDate = toIsoDate(l.nextFollowUpAt);
    if (followDate && l.status !== "BOOKED" && l.status !== "LOST") {
      events.push({
        id: `lead-fu-${l.id}`,
        type: "FOLLOW_UP",
        date: followDate,
        time: extractTime(l.nextFollowUpAt),
        title: `Follow-Up: ${l.customerName}`,
        subtitle: `${l.id} • ${l.serviceType} (${l.serviceArea})`,
        status: l.status,
        href: `/leads/${l.id}`,
        assigneeName: ownerName,
        amount: l.quotedAmount > 0 ? l.quotedAmount : null,
        amountLabel: l.quotedAmount > 0 ? "Quote (incl. GST)" : null,
        isOverdue: followDate < todayIso,
      });
    }
  }

  // 2. JOBS (Management = all; Sales = linked to their leads; Cleaner = assigned/offered to them)
  const scopedJobs = isManagement
    ? allJobs
    : isSales
      ? allJobs.filter((j) => scopedLeadIds.has(j.leadId))
      : isCleaner && myCleaner
        ? allJobs.filter(
            (j) =>
              j.cleanerId === myCleaner.id ||
              j.offeredCleanerId === myCleaner.id
          )
        : [];

  if (isCleaner) {
    allowedTypesSet.add("JOB");
  }

  for (const j of scopedJobs) {
    const jobDate = toIsoDate(j.scheduledDate);
    if (!jobDate) continue;
    const stage = normalizeJobStatus(j.status);
    const isCompleted =
      stage === "JOB_COMPLETED" ||
      stage === "FINAL_PAYMENT_CHECKED" ||
      stage === "JOB_CLOSED";
    const customerName =
      leadMap.get(j.leadId)?.customerName ||
      cleanerLeadNameMap.get(j.leadId) ||
      "Customer";
    const cleanerName = j.cleanerId
      ? cleanerMap.get(j.cleanerId) || "Assigned Cleaner"
      : "Unassigned";

    events.push({
      id: `job-${j.id}`,
      type: "JOB",
      date: jobDate,
      time: j.scheduledTime || null,
      title: `${j.serviceType} — ${customerName}`,
      subtitle: `${j.id} • ${j.serviceAddress}`,
      status: stage,
      href: isCleaner ? "/cleaner" : `/jobs/${j.id}`,
      assigneeName: cleanerName,
      amount: isCleaner ? j.cleanerPayoutAmount : j.totalAmount,
      amountLabel: isCleaner ? "Your Payout" : "Job Total (incl. GST)",
      isOverdue: !isCompleted && jobDate < todayIso,
      isUnassigned: !j.cleanerId && !isCompleted,
    });
  }

  // 3. DESIGN & WEB TASKS (Management = all; Design = assigned to them)
  const scopedTasks = isManagement
    ? allTasks
    : isDesign
      ? allTasks.filter((t) => t.assignedToId === user.id)
      : [];

  if (isManagement || isDesign) {
    allowedTypesSet.add("DESIGN");
  }

  for (const t of scopedTasks) {
    const dueDate = toIsoDate(t.dueDate);
    if (!dueDate) continue;
    const isDone = t.status === "DONE";
    events.push({
      id: `design-${t.id}`,
      type: "DESIGN",
      date: dueDate,
      title: t.title,
      subtitle: `${t.id} • ${t.category || "Design & Web"}`,
      status: t.status,
      href: "/websites-seo",
      assigneeName: t.assignedToId
        ? userMap.get(t.assignedToId) || "Design Team"
        : "Unassigned",
      isOverdue: !isDone && dueDate < todayIso,
    });
  }

  // Sort chronologically
  events.sort((a, b) => {
    const dc = a.date.localeCompare(b.date);
    if (dc !== 0) return dc;
    return (a.time || "").localeCompare(b.time || "");
  });

  // Compute Analytics Summary
  const countsByType: Record<CalendarEventType, number> = {
    JOB: 0,
    LEAD: 0,
    FOLLOW_UP: 0,
    DESIGN: 0,
  };
  let todayCount = 0;
  let next7DaysCount = 0;
  let next7DaysJobs = 0;
  let next7DaysRevenue = 0;
  let overdueCount = 0;
  let unassignedUpcomingJobs = 0;
  const upcomingDayCounts = new Map<string, number>();

  for (const ev of events) {
    countsByType[ev.type]++;
    if (ev.date === todayIso) todayCount++;
    if (ev.date >= todayIso && ev.date <= next7Iso) {
      next7DaysCount++;
      upcomingDayCounts.set(ev.date, (upcomingDayCounts.get(ev.date) || 0) + 1);
      if (ev.type === "JOB") {
        next7DaysJobs++;
        if (ev.amount && ev.amount > 0) next7DaysRevenue += ev.amount;
      }
    }
    if (ev.isOverdue) overdueCount++;
    if (ev.isUnassigned && ev.date >= todayIso) unassignedUpcomingJobs++;
  }

  let busiestDay: { date: string; count: number } | null = null;
  for (const [date, count] of upcomingDayCounts.entries()) {
    if (!busiestDay || count > busiestDay.count) {
      busiestDay = { date, count };
    }
  }

  const scopeLabel = isManagement
    ? "All Company Leads, Jobs & Design Tasks"
    : isSales
      ? "My Included Leads, Follow-Ups & Booked Jobs"
      : isDesign
        ? "My Assigned Design & Web Tasks"
        : isCleaner
          ? "My Assigned & Offered Cleaning Jobs"
          : "My Schedule";

  return {
    events,
    summary: {
      todayIso,
      todayCount,
      next7DaysCount,
      next7DaysJobs,
      next7DaysRevenue: Number(next7DaysRevenue.toFixed(2)),
      overdueCount,
      unassignedUpcomingJobs,
      busiestDay,
      countsByType,
    },
    scopeLabel,
    allowedTypes: Array.from(allowedTypesSet),
    isManagement,
  };
}
