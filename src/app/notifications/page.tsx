import Link from "next/link";
import { desc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  markNotificationReadAction,
  runRemindersNowAction,
} from "@/actions/notifications";
import { formatDateTime } from "@/lib/format";
import { Bell, RefreshCw, Check } from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  SENT: "bg-emerald-100 text-emerald-800 border-emerald-200",
  QUEUED: "bg-amber-100 text-amber-800 border-amber-200",
  READ: "bg-slate-100 text-slate-600 border-slate-200",
  FAILED: "bg-rose-100 text-rose-800 border-rose-200",
};

export default async function NotificationsPage() {
  const user = await requireUser();
  const isManagerOrOwner = hasPermission(user, "dashboard:management");
  const db = await getDb();
  await ensureSeeded(db);

  const items = isManagerOrOwner
    ? await db
        .select()
        .from(notifications)
        .orderBy(desc(notifications.createdAt))
        .limit(60)
    : await db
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

  return (
    <AppShell user={user} activePath="/notifications">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-6 h-6 text-indigo-600" />
              Notifications & Automated Reminders
            </h1>
            <p className="text-sm text-slate-500">
              Booking confirmations, cleaner job offers, accept/decline alerts,
              and automated follow-up / cash handover reminders.
            </p>
          </div>

          <form action={runRemindersNowAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Run Reminder Sweep Now
            </button>
          </form>
        </div>

        <div className="space-y-3">
          {items.map((n) => {
            const linkHref =
              n.entityType === "LEAD" && n.entityId
                ? `/leads/${n.entityId}`
                : n.entityType === "JOB" && n.entityId
                  ? `/jobs/${n.entityId}`
                  : n.entityType === "PAYMENT"
                    ? "/finance"
                    : null;

            return (
              <div
                key={n.id}
                className={`bg-white border rounded-xl p-4 shadow-sm space-y-2 ${
                  n.status === "READ"
                    ? "border-slate-200 opacity-80"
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

                  {n.status !== "READ" && (
                    <form action={markNotificationReadAction}>
                      <input
                        type="hidden"
                        name="notificationId"
                        value={n.id}
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold rounded cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        Mark Read
                      </button>
                    </form>
                  )}
                </div>

                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {linkHref ? (
                      <Link href={linkHref} className="hover:text-indigo-600">
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                  {n.recipientContact && (
                    <div className="text-[11px] text-slate-500 mt-1">
                      Recipient: <strong>{n.recipientContact}</strong>
                    </div>
                  )}
                  {n.providerResponse && (
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Delivery: {n.providerResponse}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {items.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-400">
              No notifications yet. Click <strong>Run Reminder Sweep Now</strong>{" "}
              to check for overdue follow-ups, pending deposits, unassigned
              jobs, and cash handovers.
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
