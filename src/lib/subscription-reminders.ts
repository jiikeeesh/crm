import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { subscriptions, userGroups, users } from "@/db/schema";
import { getSydneyTodayIso } from "@/lib/format";
import { sendNotification } from "@/lib/notifications";
import {
  buildSubscriptionAdminReminderEmail,
  buildSubscriptionDeveloperEscalationEmail,
  sendTitanEmail,
} from "@/lib/titan-smtp";

const ONE_MONTH_DAYS = 30;
const ESCALATION_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://squeakycrm.com"
  ).replace(/\/$/, "");
}

function diffDaysFromToday(targetIsoDate: string, todayIso: string): number {
  const target = new Date(`${targetIsoDate.slice(0, 10)}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target) || Number.isNaN(today)) return 9999;
  return Math.round((target - today) / (24 * 60 * 60 * 1000));
}

export interface SubscriptionSweepResult {
  checked: number;
  adminRemindersSent: number;
  developerEscalationsSent: number;
}

/**
 * Checks all ACTIVE subscriptions:
 * 1. If `endDate` is <= 30 days away and Admin hasn't been reminded or clicked "Noticed" yet:
 *    - Emails active OWNER (Admin) users with a 1-click "Noticed" button + creates in-app notification.
 * 2. If Admin was emailed >= 5 days ago and still hasn't clicked "Noticed" (and Developer hasn't been alerted yet):
 *    - Emails active DEVELOPER users with an escalation alert + creates in-app notification.
 */
export async function runSubscriptionReminderSweep(
  db: Database
): Promise<SubscriptionSweepResult> {
  const activeSubs = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.status, "ACTIVE"));

  if (activeSubs.length === 0) {
    return { checked: 0, adminRemindersSent: 0, developerEscalationsSent: 0 };
  }

  const todayIso = getSydneyTodayIso();
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const baseUrl = getAppBaseUrl();

  // Identify candidates before querying users
  const needAdminReminder = activeSubs.filter((s) => {
    if (s.adminRemindedAt || s.adminNoticedAt) return false;
    const daysLeft = diffDaysFromToday(s.endDate, todayIso);
    return daysLeft <= ONE_MONTH_DAYS;
  });

  const needDevEscalation = activeSubs.filter((s) => {
    if (!s.adminRemindedAt || s.adminNoticedAt || s.developerEscalatedAt) {
      return false;
    }
    const remindedMs = new Date(s.adminRemindedAt).getTime();
    if (Number.isNaN(remindedMs)) return false;
    return nowMs - remindedMs >= ESCALATION_DAYS_MS;
  });

  if (needAdminReminder.length === 0 && needDevEscalation.length === 0) {
    return {
      checked: activeSubs.length,
      adminRemindersSent: 0,
      developerEscalationsSent: 0,
    };
  }

  // Load OWNER (Admin) and DEVELOPER user accounts
  const roleRows = await db
    .select({ userId: userGroups.userId, groupId: userGroups.groupId })
    .from(userGroups)
    .where(inArray(userGroups.groupId, ["OWNER", "DEVELOPER"]));

  const relevantUserIds = [...new Set(roleRows.map((r) => r.userId))];
  const staffRows =
    relevantUserIds.length > 0
      ? await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            isActive: users.isActive,
          })
          .from(users)
          .where(inArray(users.id, relevantUserIds))
      : [];

  const activeUserById = new Map(
    staffRows.filter((u) => u.isActive).map((u) => [u.id, u])
  );

  const ownerUsers = roleRows
    .filter((r) => r.groupId === "OWNER")
    .map((r) => activeUserById.get(r.userId))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const devUsers = roleRows
    .filter((r) => r.groupId === "DEVELOPER")
    .map((r) => activeUserById.get(r.userId))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  let adminRemindersSent = 0;
  let developerEscalationsSent = 0;

  // 1. Send 1-Month Admin Renewal Reminders
  for (const sub of needAdminReminder) {
    const daysLeft = diffDaysFromToday(sub.endDate, todayIso);
    const noticeUrl = `${baseUrl}/api/subscriptions/notice/${encodeURIComponent(sub.noticeToken)}`;
    const recordsUrl = `${baseUrl}/records`;

    const recipients = ownerUsers
      .map((u) => u.email?.trim())
      .filter((e): e is string => Boolean(e && e.includes("@")));
    const finalRecipients =
      recipients.length > 0 ? [...new Set(recipients)] : ["info@squeakykleaners.com.au"];

    const mail = buildSubscriptionAdminReminderEmail({
      subscriptionId: sub.id,
      name: sub.name,
      provider: sub.provider,
      category: sub.category,
      billingCycle: sub.billingCycle,
      costAmount: sub.costAmount,
      endDate: sub.endDate,
      daysLeft,
      autoRenew: sub.autoRenew,
      notes: sub.notes,
      noticeUrl,
      recordsUrl,
    });

    let sentAny = false;
    for (const to of finalRecipients) {
      try {
        const res = await sendTitanEmail({
          senderProfile: "NOREPLY",
          to,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
        if (res.ok) sentAny = true;
      } catch {
        // Non-fatal
      }
    }

    for (const owner of ownerUsers) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: owner.id,
        eventType: "SUBSCRIPTION_EXPIRING_ADMIN",
        entityType: "SUBSCRIPTION",
        entityId: sub.id,
        title: `Subscription ending soon: ${sub.name}`,
        message: `Ends on ${sub.endDate} (${daysLeft <= 0 ? "overdue/today" : `${daysLeft} days left`}). Click "Noticed" in Operations → Records or email within 5 days.`,
      });
    }

    if (sentAny || ownerUsers.length > 0) {
      await db
        .update(subscriptions)
        .set({ adminRemindedAt: nowIso, updatedAt: nowIso })
        .where(eq(subscriptions.id, sub.id));
      adminRemindersSent++;
    }
  }

  // 2. Send 5-Day Escalation Alerts to Developers
  for (const sub of needDevEscalation) {
    const daysLeft = diffDaysFromToday(sub.endDate, todayIso);
    const noticeUrl = `${baseUrl}/api/subscriptions/notice/${encodeURIComponent(sub.noticeToken)}`;
    const recordsUrl = `${baseUrl}/records`;

    const recipients = devUsers
      .map((u) => u.email?.trim())
      .filter((e): e is string => Boolean(e && e.includes("@")));

    const mail = buildSubscriptionDeveloperEscalationEmail({
      subscriptionId: sub.id,
      name: sub.name,
      provider: sub.provider,
      category: sub.category,
      billingCycle: sub.billingCycle,
      costAmount: sub.costAmount,
      endDate: sub.endDate,
      daysLeft,
      adminRemindedAt: sub.adminRemindedAt || nowIso,
      noticeUrl,
      recordsUrl,
    });

    let sentAny = false;
    for (const to of [...new Set(recipients)]) {
      try {
        const res = await sendTitanEmail({
          senderProfile: "NOREPLY",
          to,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
        if (res.ok) sentAny = true;
      } catch {
        // Non-fatal
      }
    }

    for (const dev of devUsers) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: dev.id,
        eventType: "SUBSCRIPTION_ESCALATED_DEVELOPER",
        entityType: "SUBSCRIPTION",
        entityId: sub.id,
        title: `Escalation: Admin hasn't noticed ${sub.name}`,
        message: `Subscription ends ${sub.endDate}. Admin was alerted 5+ days ago and has not clicked "Noticed".`,
      });
    }

    if (sentAny || devUsers.length > 0) {
      await db
        .update(subscriptions)
        .set({ developerEscalatedAt: nowIso, updatedAt: nowIso })
        .where(eq(subscriptions.id, sub.id));
      developerEscalationsSent++;
    }
  }

  return {
    checked: activeSubs.length,
    adminRemindersSent,
    developerEscalationsSent,
  };
}
