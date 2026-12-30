import { and, gte, inArray, isNull, ne, notInArray } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Database } from "@/db";
import { jobs, leads, notifications, payments } from "@/db/schema";
import { notifyManagersAndOwners, sendNotification } from "./notifications";
import { buildLeadFollowUpEmail } from "./titan-smtp";
import { sendLeadFollowUpSms } from "./sms-automation";
import { syncWebsiteLeads } from "./website-leads-sync";
import { expireStaleContracts } from "./contract-expiry";
import { syncAllPendingPaymentLinks } from "./stripe-checkout";

const TWO_DAYS_MS = 48 * 3600_000;
let lastAutoFollowUpCheckMs = 0;
let lastWebsiteLeadSyncMs = 0;
let lastPendingPaymentSyncMs = 0;

/**
 * Sends a professional follow-up email from info@squeakykleaners.com.au every 2 days
 * for leads that are still only in Leads (not BOOKED and not LOST).
 */
export async function runLeadTwoDayFollowUps(
  db: Database,
  existingLeads?: (typeof leads.$inferSelect)[]
): Promise<number> {
  const now = Date.now();
  const cutoffIso = new Date(now - TWO_DAYS_MS).toISOString();
  const allLeads = existingLeads ?? (await db.select().from(leads));

  // Only open leads (still in Leads — not converted to BOOKED and not LOST) with a valid email
  // that are at least 48 hours old
  const eligible = allLeads.filter((l) => {
    if (l.status === "BOOKED" || l.status === "LOST") return false;
    const email = (l.email || "").trim();
    if (!email || !email.includes("@")) return false;
    const createdMs = new Date(l.createdAt).getTime();
    if (Number.isNaN(createdMs) || now - createdMs < TWO_DAYS_MS) return false;
    return true;
  });

  if (eligible.length === 0) return 0;

  // Check which eligible leads already received an info email in the last 48 hours
  const recentSent = await db
    .select({ entityId: notifications.entityId })
    .from(notifications)
    .where(
      and(
        inArray(notifications.eventType, [
          "LEAD_AUTO_FOLLOWUP_EMAIL",
          "LEAD_INQUIRY_ACKNOWLEDGEMENT",
        ]),
        gte(notifications.createdAt, cutoffIso)
      )
    );
  const recentlyEmailedLeadIds = new Set(
    recentSent.map((r) => r.entityId).filter(Boolean) as string[]
  );

  let sentCount = 0;
  for (const l of eligible) {
    if (recentlyEmailedLeadIds.has(l.id)) continue;
    const email = (l.email || "").trim();
    try {
      const followUp = buildLeadFollowUpEmail({
        customerName: l.customerName,
        serviceType: l.serviceType,
      });
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: email,
        eventType: "LEAD_AUTO_FOLLOWUP_EMAIL",
        title: followUp.subject,
        message: followUp.text,
        html: followUp.html,
        entityType: "LEAD",
        entityId: l.id,
        senderProfile: "INFO",
      });
      if (l.phone) {
        await sendLeadFollowUpSms(db, {
          leadId: l.id,
          customerName: l.customerName,
          phone: l.phone,
          serviceType: l.serviceType,
        });
      }
      sentCount++;
    } catch {
      // Non-fatal: continue with other leads
    }
  }
  return sentCount;
}

/**
 * Lightweight throttled check (at most once every 30 minutes per worker isolate)
 * so 2-day follow-up emails dispatch automatically during normal CRM activity as well as cron.
 */
export async function maybeTriggerLeadFollowUps(db: Database): Promise<void> {
  const now = Date.now();
  if (now - lastAutoFollowUpCheckMs < 30 * 60_000) return;
  lastAutoFollowUpCheckMs = now;
  try {
    await runLeadTwoDayFollowUps(db);
  } catch {
    // Non-fatal
  }
}

/**
 * Lightweight throttled check (at most once every 8 seconds per worker isolate)
 * so new rows in `website_quote_leads` are imported automatically while any staff
 * member is using ANY page of the CRM — without needing `/leads` open.
 */
export async function maybeSyncWebsiteLeads(db: Database): Promise<number> {
  const now = Date.now();
  if (now - lastWebsiteLeadSyncMs < 8_000) return 0;
  lastWebsiteLeadSyncMs = now;
  try {
    const res = await syncWebsiteLeads(db);
    return res.synced;
  } catch {
    return 0;
  }
}

/**
 * Lightweight throttled sweep (at most once every 8 seconds per worker isolate)
 * that checks all PENDING Square payment links so advance deposits & balance
 * payments are verified immediately while any staff member is using the CRM.
 */
export async function maybeSyncPendingPayments(db: Database): Promise<number> {
  const now = Date.now();
  if (now - lastPendingPaymentSyncMs < 8_000) return 0;
  lastPendingPaymentSyncMs = now;
  try {
    const res = await syncAllPendingPaymentLinks(db);
    return res.newlyPaid;
  } catch {
    return 0;
  }
}

export async function runReminderSweep(db: Database): Promise<{
  createdCount: number;
  overdueFollowUps: number;
  pendingDeposits: number;
  unassignedJobs: number;
  cashHeldCount: number;
  leadFollowUpEmailsSent: number;
  websiteLeadsSynced: number;
  paymentsVerified: number;
}> {
  // 0. Sync any new website quote leads from D1 `website_quote_leads` first
  const websiteSync = await syncWebsiteLeads(db);

  // 0a. Expire unfilled contracts older than 7 days -> mark INACTIVE & alert info@ from sales@
  try {
    await expireStaleContracts(db);
  } catch {
    // Non-fatal
  }

  // 0b. Enforce 7-day automatic retention policy on Saved SEO Audit & Gemini Records
  try {
    const { env } = await getCloudflareContext({ async: true });
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    await env.DB.prepare(
      `DELETE FROM seo_audit_records WHERE created_at < ?;`
    )
      .bind(sevenDaysAgo)
      .run();
  } catch {
    // Table may not exist yet or non-fatal
  }

  const now = Date.now();
  const twelveHoursAgoIso = new Date(now - 12 * 3600_000).toISOString();
  const [openLeads, unassignedOpenJobs, cashHeldPayments, recentReminders] =
    await Promise.all([
      db
        .select()
        .from(leads)
        .where(notInArray(leads.status, ["BOOKED", "LOST"])),
      db
        .select()
        .from(jobs)
        .where(and(isNull(jobs.cleanerId), ne(jobs.status, "JOB_CLOSED"))),
      db
        .select()
        .from(payments)
        .where(
          inArray(payments.status, [
            "CASH_HELD_BY_CLEANER",
            "REMITTANCE_PENDING",
          ])
        ),
      db
        .select({
          eventType: notifications.eventType,
          entityId: notifications.entityId,
        })
        .from(notifications)
        .where(
          and(
            inArray(notifications.eventType, [
              "FOLLOW_UP_REMINDER",
              "DEPOSIT_REMINDER",
              "UNASSIGNED_JOB_REMINDER",
              "CASH_HANDOVER_REMINDER",
            ]),
            gte(notifications.createdAt, twelveHoursAgoIso)
          )
        ),
    ]);

  const recentReminderKeys = new Set(
    recentReminders.map((r) => `${r.eventType}:${r.entityId || ""}`)
  );
  const wasReminded = (eventType: string, entityId: string) =>
    recentReminderKeys.has(`${eventType}:${entityId}`);

  let createdCount = 0;

  // 1. Overdue Lead Follow-Ups -> Remind Lead Owner
  const overdueLeads = openLeads.filter(
    (l) =>
      l.nextFollowUpAt &&
      new Date(l.nextFollowUpAt).getTime() < now
  );
  for (const l of overdueLeads) {
    if (!wasReminded("FOLLOW_UP_REMINDER", l.id)) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: l.leadOwnerId,
        eventType: "FOLLOW_UP_REMINDER",
        title: `Overdue Follow-Up: ${l.id} (${l.customerName})`,
        message: `Follow-up was due at ${new Date(l.nextFollowUpAt!).toLocaleString()}. Service: ${l.serviceType} (${l.serviceArea}).`,
        entityType: "LEAD",
        entityId: l.id,
      });
      recentReminderKeys.add(`FOLLOW_UP_REMINDER:${l.id}`);
      createdCount++;
    }
  }

  // 2. Pending $100 Deposit Verifications -> Remind Managers/Owners
  const pendingDeposits = openLeads.filter(
    (l) => l.status === "DEPOSIT_PENDING" || l.depositStatus === "SUBMITTED"
  );
  for (const l of pendingDeposits) {
    if (!wasReminded("DEPOSIT_REMINDER", l.id)) {
      await notifyManagersAndOwners(db, {
        eventType: "DEPOSIT_REMINDER",
        title: `Verify $100 Deposit: ${l.id} (${l.customerName})`,
        message: `Deposit reference ${l.depositReference || "pending"} is waiting for manager verification to confirm booking.`,
        entityType: "LEAD",
        entityId: l.id,
      });
      recentReminderKeys.add(`DEPOSIT_REMINDER:${l.id}`);
      createdCount++;
    }
  }

  // 3. Unassigned Confirmed Jobs -> Remind Managers/Owners
  const unassignedJobs = unassignedOpenJobs;
  for (const j of unassignedJobs) {
    if (!wasReminded("UNASSIGNED_JOB_REMINDER", j.id)) {
      await notifyManagersAndOwners(db, {
        eventType: "UNASSIGNED_JOB_REMINDER",
        title: `Unassigned Job: ${j.id} (${j.scheduledDate})`,
        message: `${j.serviceType} at ${j.serviceAddress} still needs a cleaner assigned.`,
        entityType: "JOB",
        entityId: j.id,
      });
      recentReminderKeys.add(`UNASSIGNED_JOB_REMINDER:${j.id}`);
      createdCount++;
    }
  }

  // 4. Cash Held by Cleaners -> Remind Managers/Owners for Daily Handover
  const cashHeld = cashHeldPayments;
  for (const p of cashHeld) {
    if (!wasReminded("CASH_HANDOVER_REMINDER", p.id)) {
      await notifyManagersAndOwners(db, {
        eventType: "CASH_HANDOVER_REMINDER",
        title: `Cash Handover Pending: ${p.id} ($${p.amount.toFixed(2)})`,
        message: `Job ${p.jobId || ""} has $${p.amount.toFixed(2)} held by cleaner. Verify daily handover in Finance.`,
        entityType: "PAYMENT",
        entityId: p.id,
      });
      createdCount++;
    }
  }

  // 5. Automated 2-day client follow-up emails from info@squeakykleaners.com.au (Leads only)
  const [leadFollowUpEmailsSent, paymentSync] = await Promise.all([
    runLeadTwoDayFollowUps(db, openLeads),
    syncAllPendingPaymentLinks(db).catch(() => ({ checked: 0, newlyPaid: 0 })),
  ]);
  createdCount += leadFollowUpEmailsSent;

  return {
    createdCount,
    overdueFollowUps: overdueLeads.length,
    pendingDeposits: pendingDeposits.length,
    unassignedJobs: unassignedJobs.length,
    cashHeldCount: cashHeld.length,
    leadFollowUpEmailsSent,
    websiteLeadsSynced: websiteSync.synced,
    paymentsVerified: paymentSync.newlyPaid,
  };
}
