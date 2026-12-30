import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { getCachedServiceTypes } from "@/lib/cache";
import {
  leadActivities,
  leads,
  notifications,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { maybeSyncWebsiteLeads } from "@/lib/reminders";
import { AppShell } from "@/components/AppShell";
import { PillPagination } from "@/components/PillPagination";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { GstAmountInput } from "@/components/GstAmountInput";
import { LeadsPipelineList } from "@/components/LeadsPipelineList";
import { addLeadActivityAction, createLeadAction } from "@/actions/leads";
import { isOverdue } from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  AlertTriangle,
  Plus,
  ArrowLeftRight,
  Layers,
  Lock,
  Tag,
  Users,
  Briefcase,
  Globe,
  FileSpreadsheet,
  Mail,
  PhoneCall,
} from "lucide-react";
import { SERVICE_CATEGORIES } from "@/lib/services";
import {
  DEFAULT_LEAD_SOURCES,
  getLeadSourceBadgeClass,
} from "@/lib/lead-sources";
import {
  getAllowedShiftOptions,
  getDefaultShiftOption,
  getShiftRoutingHint,
  isDeveloperUser,
  isManagerOrOwner,
} from "@/lib/shift-handoff";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    category?: string;
    service?: string;
    source?: string;
    page?: string;
    handoffPage?: string;
    error?: string;
    sharedTitle?: string;
    sharedText?: string;
    sharedUrl?: string;
  }>;
}) {
  const user = await requirePagePermission("leads:read");
  const sp = await searchParams;

  // Android / OS Share Target pre-fill (when sharing a customer enquiry into Squeaky CRM)
  const sharedCombined = [sp.sharedTitle, sp.sharedText, sp.sharedUrl]
    .map((s) => (s || "").trim())
    .filter(Boolean)
    .join(" — ");
  const hasSharedPayload = Boolean(sharedCombined);
  const sharedPhoneMatch = sharedCombined.match(
    /(?:\+?61[\s-]?4\d{2}[\s-]?\d{3}[\s-]?\d{3}|04\d{2}[\s-]?\d{3}[\s-]?\d{3}|\+?\d[\d\s()-]{7,15}\d)/
  );
  const sharedEmailMatch = sharedCombined.match(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
  );
  const prefillPhone = sharedPhoneMatch ? sharedPhoneMatch[0].trim() : "";
  const prefillEmail = sharedEmailMatch ? sharedEmailMatch[0].trim() : "";
  const prefillNotes = sharedCombined;
  const db = await getDb();
  await ensureSeeded(db);
  await maybeSyncWebsiteLeads(db);
  const formatDateTime = await getDateTimeFormatter();

  const canViewAllLeads = isManagerOrOwner(user) || isDeveloperUser(user);

  const [
    rawLeads,
    allUsers,
    allUserGroups,
    rawRecentActivities,
    activeServiceTypes,
    myLeadNotifs,
  ] = await Promise.all([
    db.select().from(leads).orderBy(desc(leads.updatedAt)),
    db.select().from(users),
    db.select().from(userGroups),
    db
      .select()
      .from(leadActivities)
      .orderBy(desc(leadActivities.createdAt))
      .limit(120),
    getCachedServiceTypes(db).then((rows) => rows.filter((st) => st.isActive)),
    canViewAllLeads
      ? Promise.resolve([])
      : db
          .select({
            entityId: notifications.entityId,
            eventType: notifications.eventType,
          })
          .from(notifications)
          .where(eq(notifications.recipientUserId, user.id)),
  ]);

  const transferredLeadIds = new Set(
    myLeadNotifs
      .filter(
        (n) =>
          n.entityId &&
          (n.eventType === "LEAD_TRANSFERRED" ||
            n.eventType === "LEAD_TRANSFER" ||
            n.eventType === "SHIFT_HANDOFF" ||
            n.eventType === "LEAD_ASSIGNED")
      )
      .map((n) => n.entityId as string)
  );

  // Management (Owner/Manager/Developer) sees all leads; Sales Reps only see leads
  // where they are Owner, Assisted, Converter, or Transferred/Handed-off to them.
  const allLeads = canViewAllLeads
    ? rawLeads
    : rawLeads.filter(
        (l) =>
          l.leadOwnerId === user.id ||
          l.assistedById === user.id ||
          l.convertedById === user.id ||
          transferredLeadIds.has(l.id)
      );

  const visibleLeadIds = new Set(allLeads.map((l) => l.id));
  const recentActivities = canViewAllLeads
    ? rawRecentActivities
    : rawRecentActivities.filter((a) => visibleLeadIds.has(a.leadId));

  const HANDOFF_PAGE_SIZE = 6;
  const totalHandoffPages = Math.max(
    1,
    Math.ceil(recentActivities.length / HANDOFF_PAGE_SIZE)
  );
  const currentHandoffPage = Math.min(
    totalHandoffPages,
    Math.max(1, Number.parseInt(sp.handoffPage || "1", 10) || 1)
  );
  const paginatedActivities = recentActivities.slice(
    (currentHandoffPage - 1) * HANDOFF_PAGE_SIZE,
    currentHandoffPage * HANDOFF_PAGE_SIZE
  );

  const salesEligibleUserIds = new Set(
    allUserGroups
      .filter(
        (ug) =>
          ug.groupId !== "CLEANER" &&
          ug.groupId !== "DEVELOPER" &&
          ug.groupId !== "DESIGN"
      )
      .map((ug) => ug.userId)
  );
  const salesStaff = allUsers.filter((u) => salesEligibleUserIds.has(u.id));

  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const serviceCategoryMap = new Map(
    activeServiceTypes.map((st) => [st.name, st.category])
  );

  const categories = Array.from(
    new Set([
      ...SERVICE_CATEGORIES,
      ...activeServiceTypes.map((st) => st.category),
    ])
  );

  const categoryFilter = sp.category || "ALL";
  const serviceFilter = sp.service || "ALL";
  const sourceFilter = sp.source || "ALL";
  const statusFilter = sp.status || "ALL";

  const allSources = Array.from(
    new Set([
      ...DEFAULT_LEAD_SOURCES,
      ...allLeads.map((l) => l.leadSource || "Sales Team"),
    ])
  );

  const getLeadCategory = (serviceType: string) =>
    serviceCategoryMap.get(serviceType) || "End of Lease & Residential";

  const categoryLeads =
    categoryFilter === "ALL"
      ? allLeads
      : allLeads.filter((l) => getLeadCategory(l.serviceType) === categoryFilter);

  const serviceLeads =
    serviceFilter === "ALL"
      ? categoryLeads
      : categoryLeads.filter((l) => l.serviceType === serviceFilter);

  const sourceLeads =
    sourceFilter === "ALL"
      ? serviceLeads
      : serviceLeads.filter(
          (l) => (l.leadSource || "Sales Team") === sourceFilter
        );

  const filteredLeads =
    statusFilter === "ALL"
      ? sourceLeads
      : sourceLeads.filter((l) => l.status === statusFilter);

  const LEADS_PAGE_SIZE = 20;
  const totalLeadsPages = Math.max(
    1,
    Math.ceil(filteredLeads.length / LEADS_PAGE_SIZE)
  );
  const currentLeadsPage = Math.min(
    totalLeadsPages,
    Math.max(1, Number.parseInt(sp.page || "1", 10) || 1)
  );
  const paginatedLeads = filteredLeads.slice(
    (currentLeadsPage - 1) * LEADS_PAGE_SIZE,
    currentLeadsPage * LEADS_PAGE_SIZE
  );

  const paginatedLeadIds = paginatedLeads.map((l) => l.id);
  const pageEmailNotifs =
    paginatedLeadIds.length > 0
      ? await db
          .select({
            entityId: notifications.entityId,
            status: notifications.status,
            providerResponse: notifications.providerResponse,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .where(
            and(
              eq(notifications.channel, "EMAIL"),
              inArray(notifications.entityId, paginatedLeadIds)
            )
          )
          .orderBy(desc(notifications.createdAt))
      : [];

  const emailSummaryByLead = new Map<
    string,
    {
      latestStatus: "SENT" | "FAILED" | "QUEUED";
      sentCount: number;
      failedCount: number;
      lastError: string | null;
    }
  >();
  for (const n of pageEmailNotifs) {
    if (!n.entityId) continue;
    const st =
      n.status === "FAILED"
        ? "FAILED"
        : n.status === "SENT"
          ? "SENT"
          : "QUEUED";
    const cur = emailSummaryByLead.get(n.entityId);
    if (!cur) {
      emailSummaryByLead.set(n.entityId, {
        latestStatus: st,
        sentCount: st === "SENT" ? 1 : 0,
        failedCount: st === "FAILED" ? 1 : 0,
        lastError: st === "FAILED" ? n.providerResponse || "Email failed" : null,
      });
    } else {
      if (st === "SENT") cur.sentCount += 1;
      if (st === "FAILED") {
        cur.failedCount += 1;
        if (!cur.lastError) cur.lastError = n.providerResponse || "Email failed";
      }
    }
  }

  const servicesInSelectedCategory =
    categoryFilter === "ALL"
      ? []
      : activeServiceTypes.filter((st) => st.category === categoryFilter);

  const buildLeadsHref = (overrides: {
    category?: string;
    service?: string;
    source?: string;
    status?: string;
    page?: number;
    handoffPage?: number;
  }) => {
    const nextCat = overrides.category ?? categoryFilter;
    const nextSvc = overrides.service ?? serviceFilter;
    const nextSrc = overrides.source ?? sourceFilter;
    const nextSt = overrides.status ?? statusFilter;
    const nextPage = overrides.page ?? currentLeadsPage;
    const nextHandoffPage = overrides.handoffPage ?? currentHandoffPage;
    const qs = new URLSearchParams();
    if (nextCat !== "ALL") qs.set("category", nextCat);
    if (nextSvc !== "ALL") qs.set("service", nextSvc);
    if (nextSrc !== "ALL") qs.set("source", nextSrc);
    if (nextSt !== "ALL") qs.set("status", nextSt);
    if (nextPage > 1) qs.set("page", String(nextPage));
    if (nextHandoffPage > 1) qs.set("handoffPage", String(nextHandoffPage));
    const q = qs.toString();
    return q ? `/leads?${q}` : "/leads";
  };

  const defaultCreateService =
    serviceFilter !== "ALL"
      ? serviceFilter
      : servicesInSelectedCategory[0]?.name ||
        activeServiceTypes[0]?.name ||
        "End of Lease Cleaning";

  const statuses = [
    "ALL",
    "NEW",
    "CONTACTED",
    "FOLLOW_UP",
    "QUOTED",
    "DEPOSIT_PENDING",
    "BOOKED",
    "LOST",
  ];

  const allowedShiftOptions = getAllowedShiftOptions(user);
  const shiftRoutingHint = getShiftRoutingHint(user);
  const canReadJobs = hasPermission(user, "jobs:read");
  const canViewCalls = hasPermission(user, "ringotel:call_alerts");
  const canManageWebSeo = hasPermission(user, "websites_seo:manage");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");
  const canManageSubscriptions = hasPermission(user, "subscriptions:manage");

  return (
    <AppShell user={user} activePath={canReadJobs ? "/jobs" : "/leads"}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900">
              Leads &amp; Shared Sales Pipeline
            </h1>
            <p className="text-sm text-slate-500">
              One record, one ID (SK-L001). Shared across AM/PM shifts with full
              attribution (Owner, Converted By, Assisted By).
            </p>
          </div>
          {canReadJobs && (
            <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5 self-start sm:self-center">
              <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              <Link
                href="/leads"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
              >
                <Users className="w-4 h-4" />
                Leads
              </Link>
              <Link
                href="/jobs"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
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
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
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

        {sp.error && (
          <div className="flex items-center gap-2 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Access restricted by RBAC policy ({sp.error}). Your role groups (
              {user.groups.join(", ")}) do not permit that section.
            </span>
          </div>
        )}

        {/* Quick Pipeline KPI Strip — Click any card to filter immediately */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {[
            {
              label: "Total Leads",
              count: allLeads.length,
              statusKey: "ALL",
              cls: "border-slate-200 text-slate-900",
            },
            {
              label: "New / Action",
              count: allLeads.filter((l) => l.status === "NEW" || l.status === "CONTACTED").length,
              statusKey: "NEW",
              cls: "border-sky-200 text-sky-800",
            },
            {
              label: "Quoted",
              count: allLeads.filter((l) => l.status === "QUOTED").length,
              statusKey: "QUOTED",
              cls: "border-indigo-200 text-indigo-800",
            },
            {
              label: "Booked",
              count: allLeads.filter((l) => l.status === "BOOKED").length,
              statusKey: "BOOKED",
              cls: "border-emerald-200 text-emerald-800",
            },
            {
              label: "Overdue Follow-Ups",
              count: allLeads.filter((l) => l.status !== "BOOKED" && l.status !== "LOST" && isOverdue(l.nextFollowUpAt)).length,
              statusKey: "FOLLOW_UP",
              cls: "border-rose-200 text-rose-700",
            },
          ].map((kpi) => {
            const active = statusFilter === kpi.statusKey;
            return (
              <Link
                key={kpi.label}
                href={buildLeadsHref({ status: kpi.statusKey })}
                className={`bg-white border rounded-xl px-3.5 py-2.5 shadow-xs hover:shadow-sm transition flex items-center justify-between gap-2 ${
                  active ? "ring-2 ring-[#0a6c7a] border-[#0a6c7a]" : kpi.cls
                }`}
              >
                <span className="text-xs font-semibold text-slate-600 truncate">
                  {kpi.label}
                </span>
                <span className="text-lg font-bold shrink-0">{kpi.count}</span>
              </Link>
            );
          })}
        </div>

        {/* Collapsible Shift Handoff Board (1-click expand so leads stay front-and-center) */}
        <details className="bg-white border border-indigo-200/80 rounded-2xl shadow-xs group">
          <summary className="px-4 py-3 cursor-pointer list-none flex flex-wrap items-center justify-between gap-2 select-none">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-sm font-bold text-slate-900">
                Shift Handoff &amp; Rep Info Exchange
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700">
                {recentActivities.length} recent
              </span>
            </div>
            <span className="text-xs font-semibold text-[#0a6c7a] group-open:hidden">
              Expand Handoff Board &darr;
            </span>
            <span className="text-xs font-semibold text-slate-500 hidden group-open:inline">
              Hide &uarr;
            </span>
          </summary>
          <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3">
            <p className="text-xs text-slate-500">{shiftRoutingHint}</p>

          {(() => {
            const transferableLeads = isManagerOrOwner(user)
              ? allLeads
              : allLeads.filter(
                  (l) =>
                    l.leadOwnerId === user.id ||
                    l.assistedById === user.id ||
                    l.convertedById === user.id
                );
            const defaultShift = getDefaultShiftOption(user);
            if (transferableLeads.length === 0) {
              return (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
                  No leads assigned to you are available to transfer right now.
                </div>
              );
            }
            return (
              <form
                action={addLeadActivityAction}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3"
              >
                <input type="hidden" name="type" value="FOLLOW_UP" />
                <select
                  name="leadId"
                  required
                  className="md:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {transferableLeads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.id} — {l.customerName}
                    </option>
                  ))}
                </select>
                {isDeveloperUser(user) ? (
                  <select
                    name="shiftLabel"
                    required
                    className="md:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {allowedShiftOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="hidden"
                      name="shiftLabel"
                      value={defaultShift.value}
                    />
                    <div
                      title="Automatically set from your logged-in account"
                      className="md:col-span-3 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-100 text-slate-700 font-medium flex items-center justify-between gap-1.5 select-none"
                    >
                      <span className="truncate">{defaultShift.label}</span>
                      <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                  </>
                )}
                <input
                  name="summary"
                  required
                  placeholder="Share update for target shift / manager (e.g. client asked for callback at 5pm)..."
                  className="md:col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="md:col-span-2 px-3 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Post Handoff
                </button>
              </form>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {paginatedActivities.map((act) => {
              const lead = leadMap.get(act.leadId);
              return (
                <Link
                  key={act.id}
                  href={`/leads/${act.leadId}`}
                  className="p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition block"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-indigo-700">
                        {act.leadId}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {lead?.customerName}
                      </span>
                      {act.shiftLabel && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                          {act.shiftLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {formatDateTime(act.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1 line-clamp-2">
                    <strong className="text-slate-900">
                      {userMap.get(act.authorId) || act.authorId}:
                    </strong>{" "}
                    {act.summary}
                  </p>
                </Link>
              );
            })}
          </div>
          {totalHandoffPages > 1 && (
            <div className="-mx-4 -mb-4 mt-3 rounded-b-2xl overflow-hidden">
              <PillPagination
                currentPage={currentHandoffPage}
                totalPages={totalHandoffPages}
                totalItems={recentActivities.length}
                pageSize={HANDOFF_PAGE_SIZE}
                makeHref={(p) => buildLeadsHref({ handoffPage: p })}
              />
            </div>
          )}
          </div>
        </details>

        {/* Compact Service Section Filter Strip */}
        <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Layers className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Filter by Service Section
            </div>
            {categoryFilter !== "ALL" && (
              <Link
                href="/leads"
                className="text-xs font-semibold text-[#0a6c7a] hover:underline"
              >
                Reset Section
              </Link>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Link
              href={buildLeadsHref({ category: "ALL", service: "ALL" })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                categoryFilter === "ALL"
                  ? "bg-[#0a6c7a] text-white border-[#0a6c7a] shadow-xs"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <span>All Services</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  categoryFilter === "ALL" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-600"
                }`}
              >
                {allLeads.length}
              </span>
            </Link>

            {categories.map((cat) => {
              const count = allLeads.filter(
                (l) => getLeadCategory(l.serviceType) === cat
              ).length;
              const active = categoryFilter === cat;
              return (
                <Link
                  key={cat}
                  href={buildLeadsHref({ category: cat, service: "ALL" })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                    active
                      ? "bg-[#0a6c7a] text-white border-[#0a6c7a] shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </Link>
              );
            })}
          </div>

          {servicesInSelectedCategory.length > 0 && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
              <Link
                href={buildLeadsHref({ service: "ALL" })}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                  serviceFilter === "ALL"
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                All in {categoryFilter} ({categoryLeads.length})
              </Link>
              {servicesInSelectedCategory.map((st) => {
                const count = categoryLeads.filter(
                  (l) => l.serviceType === st.name
                ).length;
                const active = serviceFilter === st.name;
                return (
                  <Link
                    key={st.id}
                    href={buildLeadsHref({ service: st.name })}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      active
                        ? "bg-[#0a6c7a] text-white border-[#0a6c7a]"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                    }`}
                  >
                    {st.name} ({count})
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Lead Source Filter Pills (Website, Google Ads, Facebook/IG Ads, Sales Team, Custom...) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Tag className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Lead Source / Channel
            </div>
            {sourceFilter !== "ALL" && (
              <Link
                href={buildLeadsHref({ source: "ALL" })}
                className="text-xs font-semibold text-[#0a6c7a] hover:underline"
              >
                All Sources
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Link
              href={buildLeadsHref({ source: "ALL" })}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                sourceFilter === "ALL"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              All Sources ({serviceLeads.length})
            </Link>
            {allSources.map((src) => {
              const count = serviceLeads.filter(
                (l) => (l.leadSource || "Sales Team") === src
              ).length;
              if (count === 0 && sourceFilter !== src) return null;
              const active = sourceFilter === src;
              return (
                <Link
                  key={src}
                  href={buildLeadsHref({ source: src })}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                    active
                      ? "bg-[#0a6c7a] text-white border-[#0a6c7a]"
                      : `${getLeadSourceBadgeClass(src)} hover:opacity-80`
                  }`}
                >
                  {src} ({count})
                </Link>
              );
            })}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap gap-2">
          {statuses.map((st) => {
            const count =
              st === "ALL"
                ? sourceLeads.length
                : sourceLeads.filter((l) => l.status === st).length;
            const active = statusFilter === st;
            return (
              <Link
                key={st}
                href={buildLeadsHref({ status: st })}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  active
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {st.replace("_", " ")} ({count})
              </Link>
            );
          })}
        </div>

        {/* Create New Lead Form */}
        <details
          id="create-lead-details"
          open={hasSharedPayload}
          className="bg-white border border-slate-200 rounded-xl shadow-sm"
        >
          <summary className="px-5 py-3.5 cursor-pointer flex items-center gap-2 text-sm font-semibold text-slate-900 select-none">
            <Plus className="w-4 h-4 text-indigo-600" />
            Create New Lead (auto-assigns next SK-L ID)
            {hasSharedPayload && (
              <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                Pre-filled from Share
              </span>
            )}
          </summary>
          <form
            action={createLeadAction}
            className="p-5 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Customer Name *
              </label>
              <input
                name="customerName"
                required
                placeholder="Jane Doe"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Phone *
              </label>
              <input
                name="phone"
                required
                defaultValue={prefillPhone}
                placeholder="0412 345 678"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Email
              </label>
              <input
                name="email"
                type="email"
                defaultValue={prefillEmail}
                placeholder="jane@example.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Service Address *
              </label>
              <input
                name="address"
                required
                placeholder="123 Main St, Apt 2A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Service Area *
              </label>
              <input
                name="serviceArea"
                required
                placeholder="Midtown"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Service Type
              </label>
              <select
                id="create-lead-service"
                name="serviceType"
                defaultValue={defaultCreateService}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {categories.map((cat) => {
                  const items = activeServiceTypes.filter(
                    (st) => st.category === cat
                  );
                  if (items.length === 0) return null;
                  return (
                    <optgroup key={cat} label={cat}>
                      {items.map((st) => (
                        <option key={st.id} value={st.name}>
                          {st.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Lead Source *
              </label>
              <select
                name="leadSource"
                defaultValue={sourceFilter !== "ALL" ? sourceFilter : "Sales Team"}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {allSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Or Custom Source (Manual)
              </label>
              <input
                name="customLeadSource"
                placeholder="e.g. Real Estate Agent, Flyer..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <GstAmountInput
              id="create-lead-quoted"
              name="quotedAmount"
              defaultExGst={280}
              label="Quoted Amount — Excl. GST ($)"
              compact
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Preferred Date
              </label>
              <ModernDatePicker
                name="preferredDate"
                mode="date"
                placeholder="Select preferred date"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Lead Owner
              </label>
              <select
                name="leadOwnerId"
                defaultValue={user.id}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {salesStaff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Assisted By (optional)
              </label>
              <select
                name="assistedById"
                defaultValue=""
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">None</option>
                {salesStaff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Next Follow-Up
              </label>
              <ModernDatePicker
                name="nextFollowUpAt"
                mode="datetime"
                placeholder="Select follow-up date & time"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Intake Notes
              </label>
              <textarea
                id="create-lead-notes"
                name="notes"
                defaultValue={prefillNotes}
                rows={2}
                placeholder="Home size, pets, special instructions..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg transition cursor-pointer"
              >
                Create Lead
              </button>
            </div>
          </form>
        </details>

        {/* Leads Pipeline (Mobile Cards + Desktop Table + Developer Bulk Select & Delete) */}
        <LeadsPipelineList
          canBulkDelete={hasPermission(user, "leads:bulk_delete")}
          leads={paginatedLeads.map((lead) => {
            const em = emailSummaryByLead.get(lead.id);
            return {
            id: lead.id,
            customerName: lead.customerName,
            phone: lead.phone,
            serviceArea: lead.serviceArea,
            serviceType: lead.serviceType,
            leadSource: lead.leadSource || "Sales Team",
            quotedAmount: lead.quotedAmount,
            status: lead.status,
            depositStatus: lead.depositStatus,
            emailStatus: em?.latestStatus || null,
            emailSentCount: em?.sentCount || 0,
            emailFailedCount: em?.failedCount || 0,
            emailError: em?.lastError || null,
            ownerName: userMap.get(lead.leadOwnerId) || lead.leadOwnerId,
            convertedName: lead.convertedById
              ? userMap.get(lead.convertedById) || lead.convertedById
              : null,
            assistedName: lead.assistedById
              ? userMap.get(lead.assistedById) || lead.assistedById
              : null,
            nextFollowUpFormatted: lead.nextFollowUpAt
              ? formatDateTime(lead.nextFollowUpAt)
              : null,
            isOverdue:
              lead.status !== "BOOKED" &&
              lead.status !== "LOST" &&
              isOverdue(lead.nextFollowUpAt),
          };
          })}
          paginationSlot={
            <PillPagination
              currentPage={currentLeadsPage}
              totalPages={totalLeadsPages}
              totalItems={filteredLeads.length}
              pageSize={LEADS_PAGE_SIZE}
              makeHref={(p) => buildLeadsHref({ page: p })}
            />
          }
        />
      </div>
    </AppShell>
  );
}
