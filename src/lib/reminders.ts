import { and, eq, gte } from "drizzle-orm";
import type { Database } from "@/db";
import { jobs, leads, notifications, payments } from "@/db/schema";
import { notifyManagersAndOwners, sendNotification } from "./notifications";

async function wasRecentlyReminded(
  db: Database,
  eventType: string,
  entityId: string
): Promise<boolean> {
  const cutoff = new Date(Date.now() - 12 * 3600_000).toISOString();
  const existing = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.eventType, eventType),
        eq(notifications.entityId, entityId),
        gte(notifications.createdAt, cutoff)
      )
    )
    .limit(1);
  return existing.length > 0;
}

export async function runReminderSweep(db: Database): Promise<{
  createdCount: number;
  overdueFollowUps: number;
  pendingDeposits: number;
  unassignedJobs: number;
  cashHeldCount: number;
}> {
  const now = Date.now();
  const [allLeads, allJobs, allPayments] = await Promise.all([
    db.select().from(leads),
    db.select().from(jobs),
    db.select().from(payments),
  ]);

  let createdCount = 0;

  // 1. Overdue Lead Follow-Ups -> Remind Lead Owner
  const overdueLeads = allLeads.filter(
    (l) =>
      l.status !== "BOOKED" &&
      l.status !== "LOST" &&
      l.nextFollowUpAt &&
      new Date(l.nextFollowUpAt).getTime() < now
  );
  for (const l of overdueLeads) {
    if (!(await wasRecentlyReminded(db, "FOLLOW_UP_REMINDER", l.id))) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: l.leadOwnerId,
        eventType: "FOLLOW_UP_REMINDER",
        title: `Overdue Follow-Up: ${l.id} (${l.customerName})`,
        message: `Follow-up was due at ${new Date(l.nextFollowUpAt!).toLocaleString()}. Service: ${l.serviceType} (${l.serviceArea}).`,
        entityType: "LEAD",
        entityId: l.id,
      });
      createdCount++;
    }
  }

  // 2. Pending $100 Deposit Verifications -> Remind Managers/Owners
  const pendingDeposits = allLeads.filter(
    (l) => l.status === "DEPOSIT_PENDING" || l.depositStatus === "SUBMITTED"
  );
  for (const l of pendingDeposits) {
    if (!(await wasRecentlyReminded(db, "DEPOSIT_REMINDER", l.id))) {
      await notifyManagersAndOwners(db, {
        eventType: "DEPOSIT_REMINDER",
        title: `Verify $100 Deposit: ${l.id} (${l.customerName})`,
        message: `Deposit reference ${l.depositReference || "pending"} is waiting for manager verification to confirm booking.`,
        entityType: "LEAD",
        entityId: l.id,
      });
      createdCount++;
    }
  }

  // 3. Unassigned Confirmed Jobs -> Remind Managers/Owners
  const unassignedJobs = allJobs.filter(
    (j) => !j.cleanerId && j.status !== "JOB_CLOSED"
  );
  for (const j of unassignedJobs) {
    if (!(await wasRecentlyReminded(db, "UNASSIGNED_JOB_REMINDER", j.id))) {
      await notifyManagersAndOwners(db, {
        eventType: "UNASSIGNED_JOB_REMINDER",
        title: `Unassigned Job: ${j.id} (${j.scheduledDate})`,
        message: `${j.serviceType} at ${j.serviceAddress} still needs a cleaner assigned.`,
        entityType: "JOB",
        entityId: j.id,
      });
      createdCount++;
    }
  }

  // 4. Cash Held by Cleaners -> Remind Managers/Owners for Daily Handover
  const cashHeld = allPayments.filter(
    (p) =>
      p.status === "CASH_HELD_BY_CLEANER" || p.status === "REMITTANCE_PENDING"
  );
  for (const p of cashHeld) {
    if (!(await wasRecentlyReminded(db, "CASH_HANDOVER_REMINDER", p.id))) {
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

  return {
    createdCount,
    overdueFollowUps: overdueLeads.length,
    pendingDeposits: pendingDeposits.length,
    unassignedJobs: unassignedJobs.length,
    cashHeldCount: cashHeld.length,
  };
}
