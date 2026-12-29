import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { requirePagePermission } from "@/lib/auth";
import { loadRoleScopedCalendarData } from "@/lib/calendar-data";
import { AppShell } from "@/components/AppShell";
import { CrmCalendarView } from "@/components/CrmCalendarView";
import { Calendar } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const user = await requirePagePermission("calendar:view");
  const db = await getDb();
  await ensureSeeded(db);

  const { events, summary, scopeLabel, allowedTypes, isManagement } =
    await loadRoleScopedCalendarData(db, user);

  return (
    <AppShell user={user} activePath={isManagement ? "/analytics" : "/calendar"}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-[#0a6c7a] shrink-0" />
            CRM Calendar &amp; Schedule
          </h1>
          <p className="text-sm text-slate-500">{scopeLabel}</p>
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
