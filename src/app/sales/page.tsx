import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  cleaners,
  jobDispatchRequests,
  jobs,
  leadActivities,
  leads,
  notifications,
  users,
  webSeoTasks,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { SydneyClockPill } from "@/components/SydneyClockPill";
import { TimeGreeting } from "@/components/TimeGreeting";
import { RingotelConnectCard } from "@/components/RingotelConnectCard";
import { getRingotelConfig } from "@/lib/ringotel";
import { formatCurrency, isOverdue } from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import { getLeadSourceBadgeClass } from "@/lib/lead-sources";
import {
  ArrowRight,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  Phone,
  Send,
  Sparkles,
  Sun,
  Moon,
  Users,
  AlertTriangle,
} from "lucide-react";

const TITAN_WEBMAIL_URL =
  "https://hostinger.titan.email/mail/?clearSession=true&email_account=sales%40squeakykleaners.com.au";
const RINGOTEL_URL = getRingotelConfig().webAppUrl;

const LEAD_STATUS_BADGE: Record<string, string> = {
  NEW: "bg-sky-50 text-sky-700 border-sky-200",
  CONTACTED: "bg-indigo-50 text-[#0a6c7a] border-indigo-200",
  FOLLOW_UP: "bg-amber-50 text-amber-800 border-amber-200",
  QUOTED: "bg-violet-50 text-violet-700 border-violet-200",
  DEPOSIT_PENDING: "bg-orange-50 text-orange-800 border-orange-200",
  BOOKED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  LOST: "bg-slate-100 text-slate-500 border-slate-200",
};

export default async function SalesDashboardPage() {
  const user = await requirePagePermission("leads:read");
  if (!user.groups.includes("SALES_REP")) {
    redirect("/dashboard");
  }

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [allLeads, allActivities, allUsers, myNotifications, myDispatchReqs] =
    await Promise.all([
      db.select().from(leads).orderBy(desc(leads.updatedAt)),
      db.select().from(leadActivities).orderBy(desc(leadActivities.createdAt)),
      db
        .select({ id: users.id, name: users.name, shift: users.shift })
        .from(users),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.recipientUserId, user.id))
        .orderBy(desc(notifications.createdAt)),
      db
        .select()
        .from(jobDispatchRequests)
        .where(eq(jobDispatchRequests.requestedById, user.id))
        .orderBy(desc(jobDispatchRequests.createdAt)),
    ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const leadMap = new Map(allLeads.map((l) => [l.id, l]));

  // Shift handoffs & Morning Shift tasks sent to this rep
  const handoffNotifications = myNotifications.filter(
    (n) =>
      n.eventType === "SHIFT_HANDOFF" ||
      n.eventType === "LEAD_ASSIGNED" ||
      n.eventType === "LEAD_TRANSFER" ||
      n.eventType === "LEAD_TRANSFERRED"
  );
  const transferredLeadIds = new Set(
    handoffNotifications
      .map((n) => n.entityId)
      .filter((id): id is string => Boolean(id))
  );

  // Leads visible to this sales rep (Owner, Assisting, Converted, or Transferred to them)
  const myAssignedLeads = allLeads.filter(
    (l) =>
      l.leadOwnerId === user.id ||
      l.assistedById === user.id ||
      l.convertedById === user.id ||
      transferredLeadIds.has(l.id)
  );
  const myOpenLeads = myAssignedLeads.filter(
    (l) => l.status !== "BOOKED" && l.status !== "LOST"
  );
  const myOverdueLeads = myOpenLeads.filter((l) => isOverdue(l.nextFollowUpAt));
  const myBookedLeads = myAssignedLeads.filter((l) => l.status === "BOOKED");

  // Morning Shift / Opposite Shift handoff activities from leadActivities
  const shiftHandoffActivities = allActivities
    .filter((a) => {
      const label = (a.shiftLabel || "").toUpperCase();
      const author = userMap.get(a.authorId);
      const isHandoffTag =
        label.includes("HANDOFF") ||
        label.includes("MORNING") ||
        label.includes("AM");
      const isFromMorningOrOtherShift =
        a.authorId !== user.id &&
        (isHandoffTag || (author?.shift === "AM" && user.shift !== "AM"));
      if (!isFromMorningOrOtherShift) return false;
      const lead = leadMap.get(a.leadId);
      if (!lead || lead.status === "LOST") return false;
      // Include if lead is assigned to this rep OR tagged as a shift handoff
      return (
        lead.leadOwnerId === user.id ||
        lead.assistedById === user.id ||
        label.includes("HANDOFF")
      );
    })
    .slice(0, 12);

  const pendingDispatchCount = myDispatchReqs.filter(
    (r) => r.status === "PENDING"
  ).length;

  const salesEmailAddress =
    process.env.TITAN_SMTP_USER?.trim() || "sales@squeakykleaners.com.au";
  const canAccessRingotel = hasPermission(user, "ringotel:access");

  const hasDesignRole =
    user.groups.includes("DESIGN") || hasPermission(user, "websites_seo:manage");
  const hasCleanerRole = user.groups.includes("CLEANER");

  const [mergedDesignTasks, mergedCleanerJobs] = await Promise.all([
    hasDesignRole
      ? db
          .select()
          .from(webSeoTasks)
          .orderBy(desc(webSeoTasks.updatedAt))
          .limit(8)
      : Promise.resolve([]),
    hasCleanerRole
      ? (async () => {
          const myCln = (
            await db
              .select({ id: cleaners.id })
              .from(cleaners)
              .where(eq(cleaners.userId, user.id))
              .limit(1)
          )[0];
          if (!myCln) return [];
          const allMyJobs = await db
            .select()
            .from(jobs)
            .where(eq(jobs.cleanerId, myCln.id))
            .orderBy(desc(jobs.updatedAt))
            .limit(6);
          return allMyJobs;
        })()
      : Promise.resolve([]),
  ]);

  const openDesignTasks = mergedDesignTasks.filter(
    (t) => t.status !== "COMPLETED"
  );

  return (
    <AppShell user={user} activePath="/sales">
      <div className="space-y-6">
        {/* Branded Logo-Themed Sales Hero */}
        <div className="rounded-2xl overflow-hidden bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a6c7a] text-white border border-[#124857] shadow-sm">
          <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#f5b841]" />
          <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Squeaky Kleaners"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain shrink-0 bg-[#07222b]/40 p-1"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b841]/15 border border-[#f5b841]/40 text-[#f5b841] text-[11px] font-bold uppercase tracking-wide">
                    <Sparkles className="w-3 h-3" />
                    Sales Rep Dashboard
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[#cdeaf0] text-[11px] font-semibold">
                    {user.shift === "AM" ? (
                      <>
                        <Sun className="w-3 h-3 text-[#f5b841]" />
                        Morning Shift (AM)
                      </>
                    ) : user.shift === "PM" ? (
                      <>
                        <Moon className="w-3 h-3 text-[#f5b841]" />
                        Evening Shift (PM)
                      </>
                    ) : (
                      "All Shifts"
                    )}
                  </span>
                  <SydneyClockPill variant="dark" />
                </div>
                <TimeGreeting userName={user.name} showLocalTime />
                <p className="text-xs sm:text-sm text-[#cdeaf0]/85 mt-0.5">
                  Your assigned leads, shift handoffs from the Morning Shift,
                  and quick access to the Squeaky Kleaners Sales mailbox.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={TITAN_WEBMAIL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#f5b841] hover:bg-[#e8a828] text-[#07222b] text-xs sm:text-sm font-extrabold shadow-sm transition"
              >
                <Mail className="w-4 h-4" />
                Open Sales Email
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {canAccessRingotel && (
                <a
                  href={RINGOTEL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition"
                >
                  <Phone className="w-3.5 h-3.5 text-[#f5b841]" />
                  Ringotel Calls
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <Link
                href="/leads"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition"
              >
                Leads Pipeline
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* 4 Live Sales KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                My Open Leads
              </span>
              <span className="p-2 rounded-xl bg-indigo-50 text-[#0a6c7a]">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2.5">
              {myOpenLeads.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {pendingDispatchCount} pending dispatch req.
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Shift Handoffs
              </span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
                <ArrowRightLeft className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-amber-700 mt-2.5">
              {shiftHandoffActivities.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              From Morning / opposite shift
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Overdue Follow-Ups
              </span>
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-rose-700 mt-2.5">
              {myOverdueLeads.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Need immediate follow-up
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Booked Deals
              </span>
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-emerald-700 mt-2.5">
              {myBookedLeads.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Confirmed bookings
            </div>
          </div>
        </div>

        {/* Sales Mailbox (Titan) + Ringotel Business Phone — Side-by-Side */}
        <div
          className={`grid grid-cols-1 ${
            canAccessRingotel ? "lg:grid-cols-2" : ""
          } gap-5`}
        >
        {/* Sales Email (Titan) Login & Quick Access Card */}
        <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="p-2.5 rounded-xl bg-[#07222b] text-[#f5b841] shrink-0">
                <Mail className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Sales Mailbox Login (Hostinger Titan Email)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Sign in to the official Squeaky Kleaners Sales inbox to reply
                  to customer enquiries and send quotes.
                </p>
              </div>
            </div>
            <a
              href={TITAN_WEBMAIL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0 transition"
            >
              Launch Webmail
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-3 border-t border-slate-100">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Sales Email Account
              </div>
              <div className="font-mono font-bold text-slate-900 mt-1 break-all select-all">
                {salesEmailAddress}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                IMAP / SMTP (Mobile Mail App)
              </div>
              <div className="font-mono text-[11px] text-slate-800 mt-1 break-all">
                imap.titan.email:993 &bull; smtp.titan.email:465
              </div>
            </div>
            <div className="sm:col-span-2 p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <div className="text-[10px] font-semibold uppercase text-amber-800">
                Password Access
              </div>
              <div className="text-amber-900 mt-0.5">
                Use the shared Sales mailbox password provided by your Manager
                or Admin.
              </div>
            </div>
          </div>
        </div>

        {/* Ringotel Business Phone & SMS Card (Sales, Admin, Developer) */}
        {canAccessRingotel && (
          <RingotelConnectCard {...getRingotelConfig()} />
        )}
        </div>

        {/* Morning Shift / Shift Handoff Tasks Sent to You */}
        <div className="bg-white border border-amber-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-700" />
              <h2 className="text-sm font-bold text-amber-950">
                Tasks &amp; Handoffs Sent from Morning / Opposite Shift (
                {shiftHandoffActivities.length})
              </h2>
            </div>
            <Link
              href="/notifications"
              className="text-xs font-semibold text-amber-900 hover:underline"
            >
              View Alerts ({handoffNotifications.length}) →
            </Link>
          </div>

          {shiftHandoffActivities.length === 0 &&
          handoffNotifications.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              No shift handoff tasks have been sent to you yet. When the Morning
              Shift hands off a lead or logs a handoff note, it will appear here
              immediately.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {shiftHandoffActivities.map((act) => {
                const lead = leadMap.get(act.leadId);
                const author = userMap.get(act.authorId);
                return (
                  <div
                    key={act.id}
                    className="p-4 sm:p-5 hover:bg-amber-50/30 transition space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-indigo-50 px-2 py-0.5 rounded">
                            {act.leadId}
                          </span>
                          {act.shiftLabel && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold">
                              {act.shiftLabel}
                            </span>
                          )}
                          {lead && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                LEAD_STATUS_BADGE[lead.status] ||
                                LEAD_STATUS_BADGE.NEW
                              }`}
                            >
                              {lead.status.replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-slate-900">
                          {lead
                            ? `${lead.customerName} — ${lead.serviceType}`
                            : act.leadId}
                        </div>
                      </div>

                      <Link
                        href={`/leads/${act.leadId}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0 transition"
                      >
                        Open Lead
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                      {act.summary}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        From:{" "}
                        <strong className="text-slate-700">
                          {author?.name || act.authorId}
                          {author?.shift && author.shift !== "ANY"
                            ? ` (${author.shift} Shift)`
                            : ""}
                        </strong>
                      </span>
                      {act.nextFollowUpAt && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                          <Clock className="w-3.5 h-3.5" />
                          Follow-Up: {formatDateTime(act.nextFollowUpAt)}
                        </span>
                      )}
                      <span className="text-slate-400">
                        {formatDateTime(act.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}

              {shiftHandoffActivities.length === 0 &&
                handoffNotifications.slice(0, 6).map((n) => (
                  <div
                    key={n.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-bold text-slate-900">
                        {n.title}
                      </div>
                      <div className="text-xs text-slate-600">{n.message}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTime(n.createdAt)}
                      </div>
                    </div>
                    {n.entityType === "LEAD" && n.entityId && (
                      <Link
                        href={`/leads/${n.entityId}`}
                        className="px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0"
                      >
                        Open Lead →
                      </Link>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* My Assigned Leads & Follow-Up Tasks */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              My Assigned Leads &amp; Tasks ({myOpenLeads.length})
            </h2>
            <Link
              href="/leads"
              className="text-xs font-semibold text-[#0a6c7a] hover:underline inline-flex items-center gap-1"
            >
              Open Full Pipeline
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {myOpenLeads.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              You have no open leads assigned right now.{" "}
              <Link
                href="/leads"
                className="text-[#0a6c7a] font-semibold hover:underline"
              >
                Create or claim a lead →
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myOpenLeads.map((lead) => {
                const overdue = isOverdue(lead.nextFollowUpAt);
                const roleLabel =
                  lead.leadOwnerId === user.id ? "Lead Owner" : "Assisting";
                return (
                  <div
                    key={lead.id}
                    className="p-4 sm:p-5 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-indigo-50 px-2 py-0.5 rounded">
                          {lead.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            LEAD_STATUS_BADGE[lead.status] ||
                            LEAD_STATUS_BADGE.NEW
                          }`}
                        >
                          {lead.status.replace(/_/g, " ")}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {roleLabel}
                        </span>
                        {lead.leadSource && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getLeadSourceBadgeClass(
                              lead.leadSource
                            )}`}
                          >
                            {lead.leadSource}
                          </span>
                        )}
                      </div>

                      <div className="text-sm sm:text-base font-bold text-slate-900">
                        {lead.customerName}{" "}
                        <span className="font-normal text-slate-500">
                          &bull; {lead.serviceType}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>{lead.phone}</span>
                        {lead.quotedAmount > 0 && (
                          <span className="font-semibold text-slate-700">
                            Quote: {formatCurrency(lead.quotedAmount)}
                          </span>
                        )}
                        {lead.nextFollowUpAt && (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              overdue ? "text-rose-700" : "text-slate-600"
                            }`}
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            Follow-Up: {formatDateTime(lead.nextFollowUpAt)}
                            {overdue ? " (Overdue)" : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      href={`/leads/${lead.id}`}
                      className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0 transition"
                    >
                      Work Lead
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Merged Design & Web Section (when Sales user also holds DESIGN role) */}
        {hasDesignRole && (
          <div className="bg-white border border-purple-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Design &amp; Web Tasks ({openDesignTasks.length} open)
                </h2>
                <p className="text-xs text-slate-500">
                  Merged from your Design role into your single Dashboard.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/websites-seo"
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold"
                >
                  Open Design Board →
                </Link>
                {hasPermission(user, "seo:hub") && (
                  <Link
                    href="/seo"
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                  >
                    SEO Studio
                  </Link>
                )}
              </div>
            </div>
            {openDesignTasks.length === 0 ? (
              <p className="text-xs text-slate-400">
                All Design &amp; Web tasks are completed.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {openDesignTasks.slice(0, 4).map((t) => (
                  <Link
                    key={t.id}
                    href="/websites-seo"
                    className="p-3 rounded-xl bg-purple-50/50 border border-purple-200/80 hover:border-purple-300 transition block"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-bold text-purple-700">
                        {t.id}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-purple-200 text-purple-800 font-semibold">
                        {t.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 mt-1 truncate">
                      {t.title}
                    </div>
                    {t.dueDate && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Due: {t.dueDate}
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Merged Cleaner Jobs Section (when Sales user also holds CLEANER role) */}
        {hasCleanerRole && (
          <div className="bg-white border border-teal-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Cleaner Portal ({mergedCleanerJobs.length} assigned job(s))
              </h2>
              <p className="text-xs text-slate-500">
                Merged from your Cleaner role into your single Dashboard.
              </p>
            </div>
            <Link
              href="/cleaner"
              className="px-3.5 py-2 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold"
            >
              Open My Cleaner Jobs →
            </Link>
          </div>
        )}

        {/* My Pending Job Dispatch Requests */}
        {pendingDispatchCount > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
              <Send className="w-4 h-4 text-[#0a6c7a]" />
              You have {pendingDispatchCount} pending job dispatch request(s)
              waiting for Manager/Owner approval.
            </div>
            <Link
              href="/jobs"
              className="text-xs font-semibold text-[#0a6c7a] hover:underline"
            >
              View Job Board →
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  );
}
