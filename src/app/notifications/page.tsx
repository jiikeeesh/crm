import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  clearAllNotificationsAction,
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  runRemindersNowAction,
} from "@/actions/notifications";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Bell,
  RefreshCw,
  Check,
  CheckCheck,
  Trash2,
  X,
  LayoutDashboard,
} from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  SENT: "bg-emerald-100 text-emerald-800 border-emerald-200",
  QUEUED: "bg-amber-100 text-amber-800 border-amber-200",
  READ: "bg-slate-100 text-slate-600 border-slate-200",
  FAILED: "bg-rose-100 text-rose-800 border-rose-200",
};

export default async function NotificationsPage() {
  const user = await requireUser();
  const canAdmin = hasPermission(user, "admin:manage");
  if (canAdmin) {
    redirect("/admin?tab=alerts");
  }
  const canRunReminders = hasPermission(user, "dashboard:management");
  const isCleanerOnly =
    user.groups.includes("CLEANER") &&
    !user.groups.includes("OWNER") &&
    !user.groups.includes("MANAGER") &&
    !user.groups.includes("DEVELOPER") &&
    !user.groups.includes("SALES_REP");

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  // Strictly show ONLY notifications where the logged-in user is directly involved
  const items = await db
    .select()
    .from(notifications)
    .where(
      or(
        eq(notifications.recipientUserId, user.id),
        eq(notifications.recipientContact, user.email)
      )
    )
    .orderBy(desc(notifications.createdAt))
    .limit(60);

  const unreadCount = items.filter((n) => n.status !== "READ").length;

  const activeNavPath = canRunReminders ? "/dashboard" : "/notifications";

  return (
    <AppShell user={user} activePath={activeNavPath}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              My Notifications
              {unreadCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#0a6c7a] text-white text-xs font-bold">
                  {unreadCount} unread
                </span>
              )}
            </h1>
            <p className="text-sm text-slate-500">
              Showing only alerts and assignments you are directly involved in.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canRunReminders && (
              <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 shadow-xs">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-semibold transition whitespace-nowrap"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  Dashboard
                </Link>
                <Link
                  href="/notifications"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a] text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Alerts
                </Link>
              </div>
            )}
            {unreadCount > 0 && (
              <form action={markAllNotificationsReadAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark All Read
                </button>
              </form>
            )}

            {items.length > 0 && (
              <form action={clearAllNotificationsAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </button>
              </form>
            )}

            {canRunReminders && (
              <form action={runRemindersNowAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Run Reminder Sweep
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {items.map((n) => {
            const linkHref =
              n.entityType === "LEAD" && n.entityId
                ? `/leads/${n.entityId}`
                : n.entityType === "JOB" && n.entityId
                  ? isCleanerOnly
                    ? "/cleaner"
                    : `/jobs/${n.entityId}`
                  : n.entityType === "WEB_SEO_TASK"
                    ? "/websites-seo"
                    : n.entityType === "PAYMENT"
                      ? "/finance"
                      : null;

            return (
              <div
                key={n.id}
                className={`bg-white border rounded-xl p-4 shadow-xs space-y-2 ${
                  n.status === "READ"
                    ? "border-slate-200 opacity-75"
                    : "border-indigo-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-slate-400">
                      {n.id}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {n.channel}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        STATUS_BADGE[n.status] || ""
                      }`}
                    >
                      {n.status}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {n.status !== "READ" && (
                      <form action={markNotificationReadAction}>
                        <input
                          type="hidden"
                          name="notificationId"
                          value={n.id}
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Mark Read
                        </button>
                      </form>
                    )}

                    <form action={deleteNotificationAction}>
                      <input type="hidden" name="notificationId" value={n.id} />
                      <button
                        type="submit"
                        title="Clear notification"
                        className="inline-flex items-center gap-1 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                </div>

                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {linkHref ? (
                      <Link href={linkHref} className="hover:text-[#0a6c7a]">
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                </div>
              </div>
            );
          })}

          {items.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-400">
              You have no notifications right now.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
