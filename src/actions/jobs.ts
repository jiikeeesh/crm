"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cleaners, jobs } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const VALID_JOB_STATUSES = [
  "BOOKING_CONFIRMED",
  "CLEANER_ASSIGNED",
  "CLEANER_NOTIFIED",
  "IN_PROGRESS",
  "COMPLETED",
  "JOB_CLOSED",
] as const;

export async function assignCleanerAction(formData: FormData) {
  const actor = await requirePermission("jobs:manage");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const cleanerId = String(formData.get("cleanerId") || "").trim() || null;
  const cleanerPayoutOverride = formData.get("cleanerPayoutAmount");

  const existing = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!existing) throw new Error("Job not found.");

  let payout = existing.cleanerPayoutAmount;
  if (cleanerId) {
    const cln = (
      await db
        .select()
        .from(cleaners)
        .where(eq(cleaners.id, cleanerId))
        .limit(1)
    )[0];
    if (!cln) throw new Error("Selected cleaner not found.");
    if (cleanerPayoutOverride && String(cleanerPayoutOverride).trim() !== "") {
      payout = Number(cleanerPayoutOverride);
    } else if (cln.rateType === "PERCENTAGE") {
      payout = Number(((existing.totalAmount * cln.agreedRate) / 100).toFixed(2));
    } else {
      payout = cln.agreedRate;
    }
  } else {
    payout = 0;
  }

  const nextStatus =
    cleanerId && existing.status === "BOOKING_CONFIRMED"
      ? "CLEANER_ASSIGNED"
      : existing.status;

  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      cleanerId,
      cleanerPayoutAmount: Number.isFinite(payout) ? payout : 0,
      status: nextStatus,
      updatedAt: now,
    })
    .where(eq(jobs.id, jobId));

  await logAudit(db, {
    actorId: actor.id,
    action: "JOB_CLEANER_ASSIGNED",
    entityType: "JOB",
    entityId: jobId,
    details: { cleanerId, cleanerPayoutAmount: payout, status: nextStatus },
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

export async function logCleanerNotificationAction(formData: FormData) {
  const actor = await requirePermission("jobs:manage");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const channel = String(formData.get("channel") || "WhatsApp").trim();

  const existing = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!existing) throw new Error("Job not found.");
  if (!existing.cleanerId) {
    throw new Error("Assign a cleaner before logging cleaner notification.");
  }

  const now = new Date().toISOString();
  const nextStatus =
    existing.status === "BOOKING_CONFIRMED" ||
    existing.status === "CLEANER_ASSIGNED"
      ? "CLEANER_NOTIFIED"
      : existing.status;

  await db
    .update(jobs)
    .set({
      cleanerNotifiedAt: now,
      cleanerNotifiedById: actor.id,
      cleanerNotificationChannel: channel,
      status: nextStatus,
      updatedAt: now,
    })
    .where(eq(jobs.id, jobId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_NOTIFIED",
    entityType: "JOB",
    entityId: jobId,
    details: { cleanerId: existing.cleanerId, channel, notifiedAt: now },
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

export async function updateJobStatusAction(formData: FormData) {
  const actor = await requirePermission("jobs:manage");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const status = String(formData.get("status") || "").trim();
  const notes = String(formData.get("notes") || "").trim();

  if (!(VALID_JOB_STATUSES as readonly string[]).includes(status)) {
    throw new Error("Invalid job status.");
  }

  const existing = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!existing) throw new Error("Job not found.");

  // Enforce accounting rule: cannot close a job while cleaner still holds unremitted cash
  if (
    status === "JOB_CLOSED" &&
    (existing.paymentStatus === "CASH_HELD_BY_CLEANER" ||
      existing.paymentStatus === "REMITTANCE_PENDING")
  ) {
    throw new Error(
      "Cannot close job while cash is still held by cleaner. Verify daily handover in Finance first."
    );
  }

  const now = new Date().toISOString();
  await db
    .update(jobs)
    .set({
      status,
      notes: notes || existing.notes,
      updatedAt: now,
    })
    .where(eq(jobs.id, jobId));

  await logAudit(db, {
    actorId: actor.id,
    action: "JOB_STATUS_UPDATED",
    entityType: "JOB",
    entityId: jobId,
    details: { fromStatus: existing.status, toStatus: status },
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}
