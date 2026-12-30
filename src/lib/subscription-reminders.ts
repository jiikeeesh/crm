import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { notifications, subscriptions, userGroups, users } from "@/db/schema";
import { getSydneyTodayIso } from "@/lib/format";
import { sendNotification } from "@/lib/notifications";
import { extractTechomBilledCredits } from "@/lib/techom-sms";
import {
  buildSubscriptionAdminReminderEmail,
  buildSubscriptionDeveloperEscalationEmail,
  sendTitanEmail,
} from "@/lib/titan-smtp";

const ONE_MONTH_DAYS = 30;
const ESCALATION_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
export const SMS_BUNDLE_CREDITS = 1000;
export const SMS_BUNDLE_COST_AUD = 65;
export const SMS_LOW_CREDIT_THRESHOLD = 150; // Alert Admin when <= 150 SMS credits remain (85%+ used)

function isSmsBundleSubscription(sub: {
  id: string;
  category: string;
  name: string;
}): boolean {
  return (
    sub.id === "SUB-SMS-1000" ||
    (sub.category === "PHONE_SMS" && /sms/i.test(sub.name))
  );
}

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

  // Compute live SMS bundle usage only if an active SMS bundle subscription exists
  const hasSmsSub = activeSubs.some((s) => isSmsBundleSubscription(s));
  let smsCreditsUsed = 0;
  let smsCreditsRemaining = SMS_BUNDLE_CREDITS;
  let smsUsageSummary: string | null = null;
  if (hasSmsSub) {
    const smsRows = await db
      .select({
        status: notifications.status,
        eventType: notifications.eventType,
        providerResponse: notifications.providerResponse,
      })
      .from(notifications)
      .where(eq(notifications.channel, "SMS"));

    const sentOutbound = smsRows.filter(
      (r) => r.status === "SENT" && r.eventType !== "INBOUND_SMS_REPLY"
    );
    smsCreditsUsed = sentOutbound.reduce(
      (sum, r) => sum + extractTechomBilledCredits(r.providerResponse),
      0
    );
    smsCreditsRemaining = Math.max(0, SMS_BUNDLE_CREDITS - smsCreditsUsed);
    const usedPct = Math.min(
      100,
      Number(((smsCreditsUsed / SMS_BUNDLE_CREDITS) * 100).toFixed(1))
    );
    const costUsed = Number(
      ((smsCreditsUsed * SMS_BUNDLE_COST_AUD) / SMS_BUNDLE_CREDITS).toFixed(2)
    );
    smsUsageSummary = `SMS Credits Near Finishing: ${smsCreditsUsed.toLocaleString()} / ${SMS_BUNDLE_CREDITS.toLocaleString()} used (${usedPct}%) • ${smsCreditsRemaining.toLocaleString()} SMS remaining • A$${costUsed.toFixed(2)} of A$${SMS_BUNDLE_COST_AUD.toFixed(2)} bundle used • Sender 61420141070.`;
  }

  // Identify candidates before querying users
  const needAdminReminder = activeSubs.filter((s) => {
    if (s.adminRemindedAt || s.adminNoticedAt) return false;
    const daysLeft = diffDaysFromToday(s.endDate, todayIso);
    const lowSmsCredits =
      isSmsBundleSubscription(s) &&
      smsCreditsRemaining <= SMS_LOW_CREDIT_THRESHOLD;
    return daysLeft <= ONE_MONTH_DAYS || lowSmsCredits;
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

  // 1. Send 1-Month Admin Renewal Reminders (or Low SMS Credits Alert)
  for (const sub of needAdminReminder) {
    const daysLeft = diffDaysFromToday(sub.endDate, todayIso);
    const isLowSms =
      isSmsBundleSubscription(sub) &&
      smsCreditsRemaining <= SMS_LOW_CREDIT_THRESHOLD;
    const noticeUrl = `${baseUrl}/api/subscriptions/notice/${encodeURIComponent(sub.noticeToken)}`;
    const recordsUrl = `${baseUrl}/records`;

    const recipients = ownerUsers
      .map((u) => u.email?.trim())
      .filter((e): e is string => Boolean(e && e.includes("@")));
    const finalRecipients =
      recipients.length > 0 ? [...new Set(recipients)] : ["info@squeakykleaners.com.au"];

    const combinedNotes = [
      isLowSms && smsUsageSummary ? smsUsageSummary : "",
      sub.notes || "",
    ]
      .filter(Boolean)
      .join(" | ");

    const mail = buildSubscriptionAdminReminderEmail({
      subscriptionId: sub.id,
      name: isLowSms
        ? `${sub.name} (${smsCreditsRemaining} SMS Left)`
        : sub.name,
      provider: sub.provider,
      category: sub.category,
      billingCycle: sub.billingCycle,
      costAmount: sub.costAmount,
      endDate: sub.endDate,
      daysLeft,
      autoRenew: sub.autoRenew,
      notes: combinedNotes || null,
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
        title: isLowSms
          ? `SMS Bundle Low (${smsCreditsRemaining} SMS Left): ${sub.name}`
          : `Subscription ending soon: ${sub.name}`,
        message: isLowSms
          ? `${smsUsageSummary} Click "Noticed" in Operations → Subscriptions or email within 5 days.`
          : `Ends on ${sub.endDate} (${daysLeft <= 0 ? "overdue/today" : `${daysLeft} days left`}). Click "Noticed" in Operations → Subscriptions or email within 5 days.`,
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
    const isLowSms =
      isSmsBundleSubscription(sub) &&
      smsCreditsRemaining <= SMS_LOW_CREDIT_THRESHOLD;
    const noticeUrl = `${baseUrl}/api/subscriptions/notice/${encodeURIComponent(sub.noticeToken)}`;
    const recordsUrl = `${baseUrl}/records`;

    const recipients = devUsers
      .map((u) => u.email?.trim())
      .filter((e): e is string => Boolean(e && e.includes("@")));

    const mail = buildSubscriptionDeveloperEscalationEmail({
      subscriptionId: sub.id,
      name: isLowSms
        ? `${sub.name} (${smsCreditsRemaining} SMS Left)`
        : sub.name,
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
        title: isLowSms
          ? `Escalation: Admin hasn't noticed Low SMS (${smsCreditsRemaining} left)`
          : `Escalation: Admin hasn't noticed ${sub.name}`,
        message: isLowSms
          ? `${smsUsageSummary} Admin was alerted 5+ days ago and has not clicked "Noticed".`
          : `Subscription ends ${sub.endDate}. Admin was alerted 5+ days ago and has not clicked "Noticed".`,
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
