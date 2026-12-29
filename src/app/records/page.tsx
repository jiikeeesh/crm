import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { subscriptions } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import {
  createSubscriptionAction,
  deleteSubscriptionAction,
  markSubscriptionNoticedAction,
  triggerSubscriptionAlertsAction,
  updateSubscriptionAction,
} from "@/actions/subscriptions";
import { runSubscriptionReminderSweep } from "@/lib/subscription-reminders";
import { formatCurrency, getSydneyTodayIso } from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  AlertTriangle,
  BellRing,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Globe,
  Mail,
  PhoneCall,
  Plus,
  Trash2,
  Users,
} from "lucide-react";

const CATEGORIES = [
  "DOMAIN",
  "HOSTING",
  "EMAIL",
  "PHONE_SMS",
  "SOFTWARE",
  "INSURANCE",
  "OTHER",
] as const;

const CYCLES = ["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"] as const;

function daysUntil(endDateIso: string, todayIso: string): number {
  const end = new Date(`${endDateIso.slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(end) || Number.isNaN(today)) return 999;
  return Math.round((end - today) / (24 * 60 * 60 * 1000));
}

export default async function OperationsRecordsPage() {
  const user = await requirePagePermission("subscriptions:manage");
  const canReadLeads = hasPermission(user, "leads:read");
  const canViewCalls = hasPermission(user, "ringotel:call_alerts");
  const canManageWebSeo = hasPermission(user, "websites_seo:manage");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");

  const db = await getDb();
  await ensureSeeded(db);

  // Automatically check due 1-month Admin alerts & 5-day Developer escalations
  try {
    await runSubscriptionReminderSweep(db);
  } catch {
    // Non-fatal
  }

  const formatDateTime = await getDateTimeFormatter();
  const todayIso = getSydneyTodayIso();

  const allSubs = await db
    .select()
    .from(subscriptions)
    .orderBy(asc(subscriptions.endDate));

  const activeSubs = allSubs.filter((s) => s.status === "ACTIVE");
  const endingSoonSubs = activeSubs.filter((s) => daysUntil(s.endDate, todayIso) <= 30);
  const awaitingNoticeCount = activeSubs.filter(
    (s) => Boolean(s.adminRemindedAt) && !s.adminNoticedAt
  ).length;
  const escalatedCount = activeSubs.filter(
    (s) => Boolean(s.developerEscalatedAt) && !s.adminNoticedAt
  ).length;

  return (
    <AppShell user={user} activePath="/jobs">
      <div className="space-y-6">
        {/* Header + Operations Pill Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              Subscription Records
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Admin &amp; Developer subscription tracker. End dates sync to the CRM Calendar,
              email Admin 1 month prior with a <strong>Noticed</strong> button, and escalate
              to Developer after 5 days if unnoticed.
            </p>
          </div>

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
              <Link
                href="/records"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs transition whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Records
              </Link>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Active Subscriptions</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{activeSubs.length}</div>
          </div>
          <div className="bg-white border border-amber-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-amber-700">Ending Within 30 Days</div>
            <div className="text-2xl font-bold text-amber-700 mt-1">{endingSoonSubs.length}</div>
          </div>
          <div className="bg-white border border-indigo-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-indigo-700">Awaiting Admin Notice</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">{awaitingNoticeCount}</div>
          </div>
          <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-rose-700">Escalated to Developer (5d+)</div>
            <div className="text-2xl font-bold text-rose-700 mt-1">{escalatedCount}</div>
          </div>
        </div>

        {/* Quick Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0a6c7a] shrink-0" />
            All active subscription end dates automatically appear on the{" "}
            <Link
              href="/analytics?tab=calendar"
              className="font-semibold text-[#0a6c7a] hover:underline"
            >
              CRM Calendar
            </Link>
            .
          </div>
          <form action={triggerSubscriptionAlertsAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Check &amp; Send Due Alerts Now
            </button>
          </form>
        </div>

        {/* Add Subscription Form */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#0a6c7a]" />
            Add Subscription Record
          </h2>
          <form
            action={createSubscriptionAction}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Subscription Name *
              </label>
              <input
                name="name"
                required
                placeholder="e.g. Cloudflare Workers, Titan Email, Domain"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Provider / Vendor
              </label>
              <input
                name="provider"
                placeholder="e.g. Cloudflare, Techom, GoDaddy"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Category
              </label>
              <select
                name="category"
                defaultValue="SOFTWARE"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Billing Cycle
              </label>
              <select
                name="billingCycle"
                defaultValue="YEARLY"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CYCLES.map((c) => (
                  <option key={c} value={c}>
                    {c.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Cost (AUD)
              </label>
              <input
                name="costAmount"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Start Date
              </label>
              <input
                name="startDate"
                type="date"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                End / Renewal Date * (Synced to Calendar)
              </label>
              <input
                name="endDate"
                type="date"
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2 pb-2">
              <input
                id="autoRenew"
                name="autoRenew"
                type="checkbox"
                className="w-4 h-4 accent-[#0a6c7a]"
              />
              <label htmlFor="autoRenew" className="text-xs font-medium text-slate-700">
                Auto-Renew Enabled
              </label>
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Notes / Account Email / Renewal Instructions
              </label>
              <input
                name="notes"
                placeholder="Account login email, card on file, or renewal instructions..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Subscription
              </button>
            </div>
          </form>
        </div>

        {/* Subscription Records List */}
        {allSubs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            No subscription records added yet. Add your first subscription above to track end
            dates on the calendar and enable automated 1-month Admin + 5-day Developer
            escalation alerts.
          </div>
        ) : (
          <div className="space-y-3">
            {allSubs.map((sub) => {
              const dLeft = daysUntil(sub.endDate, todayIso);
              const isExpired = sub.status === "ACTIVE" && dLeft < 0;
              const isUrgent = sub.status === "ACTIVE" && dLeft >= 0 && dLeft <= 7;
              const isWithinMonth = sub.status === "ACTIVE" && dLeft > 7 && dLeft <= 30;

              const daysBadgeClass =
                sub.status !== "ACTIVE"
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : isExpired || isUrgent
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : isWithinMonth
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200";

              const daysLabel =
                sub.status !== "ACTIVE"
                  ? sub.status
                  : isExpired
                    ? `Expired ${Math.abs(dLeft)}d ago`
                    : dLeft === 0
                      ? "Ends Today"
                      : `${dLeft}d left`;

              return (
                <div
                  key={sub.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                          {sub.id}
                        </span>
                        <span className="text-base font-bold text-slate-900">
                          {sub.name}
                        </span>
                        {sub.provider && (
                          <span className="text-xs font-medium text-slate-500">
                            • {sub.provider}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {sub.category.replaceAll("_", " ")} •{" "}
                          {sub.billingCycle.replaceAll("_", " ")}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${daysBadgeClass}`}
                        >
                          {daysLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>
                          <strong>End Date:</strong> {sub.endDate}
                        </span>
                        {sub.startDate && (
                          <span>
                            <strong>Start:</strong> {sub.startDate}
                          </span>
                        )}
                        <span>
                          <strong>Cost:</strong>{" "}
                          {sub.costAmount > 0 ? formatCurrency(sub.costAmount) : "—"}
                        </span>
                        <span>
                          <strong>Auto-Renew:</strong> {sub.autoRenew ? "Yes" : "Manual"}
                        </span>
                      </div>

                      {sub.notes && (
                        <p className="text-xs text-slate-500">{sub.notes}</p>
                      )}
                    </div>

                    {/* Alert / Escalation Status + Quick Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {sub.adminNoticedAt ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Noticed by {sub.adminNoticedBy || "Admin"} (
                          {formatDateTime(sub.adminNoticedAt)})
                        </span>
                      ) : sub.developerEscalatedAt ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Escalated to Developer ({formatDateTime(sub.developerEscalatedAt)})
                        </span>
                      ) : sub.adminRemindedAt ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          Admin Emailed ({formatDateTime(sub.adminRemindedAt)}) • 5d Escalation
                          Armed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-xs font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Alert scheduled 30d before end
                        </span>
                      )}

                      {sub.status === "ACTIVE" && !sub.adminNoticedAt && (
                        <form action={markSubscriptionNoticedAction}>
                          <input type="hidden" name="id" value={sub.id} />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Noticed
                          </button>
                        </form>
                      )}

                      <ConfirmDeleteFormButton
                        action={deleteSubscriptionAction}
                        hiddenFields={{ id: sub.id }}
                        title={`Delete Subscription "${sub.name}"?`}
                        description={`This permanently removes ${sub.id} (${sub.name}) from Operations Records and the Calendar.`}
                        confirmLabel="Yes, Delete"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </ConfirmDeleteFormButton>
                    </div>
                  </div>

                  {/* Collapsible Edit / Renew Form */}
                  <details className="pt-2 border-t border-slate-100">
                    <summary className="text-xs font-semibold text-[#0a6c7a] cursor-pointer hover:underline select-none">
                      Edit / Renew Subscription
                    </summary>
                    <form
                      action={updateSubscriptionAction}
                      className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                    >
                      <input type="hidden" name="id" value={sub.id} />
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Name *
                        </label>
                        <input
                          name="name"
                          required
                          defaultValue={sub.name}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Provider
                        </label>
                        <input
                          name="provider"
                          defaultValue={sub.provider || ""}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Category
                        </label>
                        <select
                          name="category"
                          defaultValue={sub.category}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Cycle
                        </label>
                        <select
                          name="billingCycle"
                          defaultValue={sub.billingCycle}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {CYCLES.map((c) => (
                            <option key={c} value={c}>
                              {c.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Cost (AUD)
                        </label>
                        <input
                          name="costAmount"
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={sub.costAmount}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Start Date
                        </label>
                        <input
                          name="startDate"
                          type="date"
                          defaultValue={sub.startDate || ""}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          End / Renewal Date * (Changing resets alerts)
                        </label>
                        <input
                          name="endDate"
                          type="date"
                          required
                          defaultValue={sub.endDate}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Status
                        </label>
                        <select
                          name="status"
                          defaultValue={sub.status}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="RENEWED">RENEWED</option>
                          <option value="CANCELLED">CANCELLED</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Notes
                        </label>
                        <input
                          name="notes"
                          defaultValue={sub.notes || ""}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="flex items-center gap-2 pb-1.5">
                        <input
                          id={`autoRenew-${sub.id}`}
                          name="autoRenew"
                          type="checkbox"
                          defaultChecked={sub.autoRenew}
                          className="w-3.5 h-3.5 accent-[#0a6c7a]"
                        />
                        <label
                          htmlFor={`autoRenew-${sub.id}`}
                          className="text-xs text-slate-700"
                        >
                          Auto-Renew
                        </label>
                      </div>
                      <div>
                        <button
                          type="submit"
                          className="w-full px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Save Changes
                        </button>
                      </div>
                    </form>
                  </details>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
