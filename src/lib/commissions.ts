import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  commissionEntries,
  commissionRules,
  jobs,
  leads,
  users,
} from "@/db/schema";

export async function syncJobCommissions(
  db: Database,
  jobId: string
): Promise<void> {
  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) return;

  const lead = (
    await db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1)
  )[0];
  if (!lead) return;

  const rule = (
    await db
      .select()
      .from(commissionRules)
      .where(eq(commissionRules.id, "DEFAULT"))
      .limit(1)
  )[0];

  // Only calculate commission splits when rules are approved
  if (!rule || !rule.isApproved) return;

  const isPaymentSatisfied =
    !rule.requireFinalPayment ||
    job.paymentStatus === "FULLY_PAID" ||
    job.status === "FINAL_PAYMENT_CHECKED" ||
    job.status === "JOB_CLOSED";

  const targetStatus = isPaymentSatisfied
    ? "ELIGIBLE"
    : "LOCKED_PENDING_PAYMENT";

  const existingEntries = await db
    .select()
    .from(commissionEntries)
    .where(eq(commissionEntries.jobId, job.id));

  // If entries already exist, unlock any LOCKED_PENDING_PAYMENT entries when payment is satisfied
  if (existingEntries.length > 0) {
    if (isPaymentSatisfied) {
      for (const entry of existingEntries) {
        if (entry.status === "LOCKED_PENDING_PAYMENT") {
          await db
            .update(commissionEntries)
            .set({ status: "ELIGIBLE" })
            .where(eq(commissionEntries.id, entry.id));
        }
      }
    }
    return;
  }

  // Compute total commission pool using converter's rate (or lead owner's rate, fallback 10%)
  const primaryRepId = lead.convertedById || lead.leadOwnerId;
  const primaryUser = (
    await db.select().from(users).where(eq(users.id, primaryRepId)).limit(1)
  )[0];

  const baseRate =
    primaryUser && primaryUser.commissionRate > 0
      ? primaryUser.commissionRate
      : 0.1;
  const totalPool = Number((job.totalAmount * baseRate).toFixed(2));
  if (totalPool <= 0) return;

  // Build weighted participants based on approved split rules
  const participants: {
    userId: string;
    role: "OWNER" | "CONVERTER" | "ASSISTANT";
    weight: number;
  }[] = [];

  if (lead.leadOwnerId && rule.ownerSharePct > 0) {
    participants.push({
      userId: lead.leadOwnerId,
      role: "OWNER",
      weight: rule.ownerSharePct,
    });
  }
  if (lead.convertedById && rule.converterSharePct > 0) {
    participants.push({
      userId: lead.convertedById,
      role: "CONVERTER",
      weight: rule.converterSharePct,
    });
  }
  if (lead.assistedById && rule.assistantSharePct > 0) {
    participants.push({
      userId: lead.assistedById,
      role: "ASSISTANT",
      weight: rule.assistantSharePct,
    });
  }

  if (participants.length === 0) return;

  const totalWeight = participants.reduce((sum, p) => sum + p.weight, 0);
  const now = new Date().toISOString();

  for (const p of participants) {
    const normalizedPct = Number(((p.weight / totalWeight) * 100).toFixed(1));
    const amount = Number(((totalPool * p.weight) / totalWeight).toFixed(2));
    if (amount <= 0) continue;

    const entryId = await nextRecordId(db, "COMMISSION");
    await db.insert(commissionEntries).values({
      id: entryId,
      jobId: job.id,
      leadId: lead.id,
      userId: p.userId,
      role: p.role,
      sharePct: normalizedPct,
      amount,
      status: targetStatus,
      createdAt: now,
    });
  }

  await db
    .update(jobs)
    .set({ commissionAmount: totalPool, updatedAt: now })
    .where(eq(jobs.id, job.id));
}
