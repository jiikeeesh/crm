import Link from "next/link";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { loadRoleScopedCalendarData } from "@/lib/calendar-data";
import { AppShell } from "@/components/AppShell";
import { CrmCalendarView } from "@/components/CrmCalendarView";
import {
  Briefcase,
  Calendar,
  Globe,
  Mail,
  PhoneCall,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const user = await requirePagePermission("calendar:view");
  const db = await getDb();
  await ensureSeeded(db);

  const { events, summary, scopeLabel, allowedTypes, isManagement } =
    await loadRoleScopedCalendarData(db, user);

  const canReadLeads = hasPermission(user, "leads:read");
  const canReadJobs = hasPermission(user, "jobs:read");
  const canViewCalls = hasPermission(user, "ringotel:call_alerts");
  const canManageWebSeo = hasPermission(user, "websites_seo:manage");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");

  return (
    <AppShell
      user={user}
      activePath={isManagement ? (canReadJobs ? "/jobs" : "/leads") : "/calendar"}
    >
      <div className="space-y-6">
        {/* Header + Operations Pill Tabs (for Developer, Owner & Manager) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              CRM Calendar &amp; Schedule
            </h1>
            <p className="text-sm text-slate-500">{scopeLabel}</p>
          </div>

          {isManagement && (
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
                {canReadJobs && (
                  <Link
                    href="/jobs"
                    prefetch={true}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                  >
                    <Briefcase className="w-4 h-4" />
                    Jobs
                  </Link>
                )}
                <Link
                  href="/calendar"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
                >
                  <Calendar className="w-4 h-4" />
                  Calendar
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
              </div>
            </div>
          )}
        </div>

        {/* Quick Role KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Scheduled Today
            </div>
            <div className="text-2xl font-bold text-[#07222b] mt-1">
              {summary.todayCount}
            </div>
          </div>
          <div className="bg-[#f3f8f8] border border-[#cde0e3] rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-[#0a6c7a]">
              Next 7 Days
            </div>
            <div className="text-2xl font-bold text-[#07222b] mt-1">
              {summary.next7DaysCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Total on Calendar
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {events.length}
            </div>
          </div>
          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-rose-700">Overdue</div>
            <div className="text-2xl font-bold text-rose-900 mt-1">
              {summary.overdueCount}
            </div>
          </div>
        </div>

        {/* Interactive Calendar */}
        <CrmCalendarView
          events={events}
          todayIso={summary.todayIso}
          allowedTypes={allowedTypes}
          scopeLabel={scopeLabel}
        />
      </div>
    </AppShell>
  );
}
