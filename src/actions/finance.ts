"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { commissionEntries, jobs, leads, payments } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { syncJobCommissions } from "@/lib/commissions";
import { sendNotification } from "@/lib/notifications";
import { buildPaymentReceivedEmail } from "@/lib/titan-smtp";

async function recomputeJobPaymentStatus(db: Database, jobId: string) {
  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) return;

  const jobPayments = await db
    .select()
    .from(payments)
    .where(eq(payments.jobId, jobId));

  const hasCashHeldByCleaner = jobPayments.some(
    (p) =>
      p.status === "CASH_HELD_BY_CLEANER" || p.status === "REMITTANCE_PENDING"
  );

  let nextStatus: string;
  if (hasCashHeldByCleaner) {
    // Accounting rule: MUST remain CASH_HELD_BY_CLEANER until handover verified
    nextStatus = "CASH_HELD_BY_CLEANER";
  } else {
    const netSettled = jobPayments
      .filter((p) => p.status === "VERIFIED" || p.status === "REMITTED")
      .reduce((sum, p) => sum + p.amount, 0);

    if (netSettled >= job.totalAmount && job.totalAmount > 0) {
      nextStatus = "FULLY_PAID";
    } else if (netSettled >= 100) {
      nextStatus = "DEPOSIT_PAID";
    } else if (netSettled > 0) {
      nextStatus = "PARTIAL";
    } else {
      nextStatus = "UNPAID";
    }
  }

  await db
    .update(jobs)
    .set({
      paymentStatus: nextStatus,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(jobs.id, jobId));

  // Automatically unlock commission entries once job becomes FULLY_PAID
  await syncJobCommissions(db, jobId);
}

export async function recordPaymentAction(formData: FormData) {
  const actor = await requirePermission("finance:record");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const kind = String(formData.get("kind") || "BALANCE").trim();
  const method = String(formData.get("method") || "ONLINE").trim();
  const amount = Number(formData.get("amount") || 0);
  const reference = String(formData.get("reference") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!jobId || !Number.isFinite(amount) || amount <= 0) {
    throw new Error("Valid job and positive payment amount are required.");
  }

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) throw new Error("Job not found.");

  // Enforce accounting rule: cash collected by a cleaner is NEVER immediately verified
  const paymentStatus =
    method === "CASH_TO_CLEANER" ? "CASH_HELD_BY_CLEANER" : "VERIFIED";

  const now = new Date().toISOString();
  const payId = await nextRecordId(db, "PAYMENT");

  await db.insert(payments).values({
    id: payId,
    jobId: job.id,
    leadId: job.leadId,
    kind,
    method,
    amount,
    status: paymentStatus,
    reference,
    notes,
    isLocked: true,
    recordedById: actor.id,
    recordedAt: now,
  });

  await recomputeJobPaymentStatus(db, job.id);

  await logAudit(db, {
    actorId: actor.id,
    action: "PAYMENT_RECORDED",
    entityType: "PAYMENT",
    entityId: payId,
    details: { jobId: job.id, kind, method, amount, status: paymentStatus, reference },
  });

  // Email the customer via Titan SMTP confirming payment received
  const lead = (
    await db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1)
  )[0];
  if (lead?.email) {
    const emailContent = buildPaymentReceivedEmail({
      customerName: lead.customerName,
      jobId: job.id,
      leadId: job.leadId,
      amount,
      paymentKind: kind,
      paymentMethod: method,
      reference,
    });
    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: lead.email,
      eventType: "PAYMENT_RECEIVED_EMAIL",
      title: emailContent.subject,
      message: emailContent.text,
      html: emailContent.html,
      entityType: "PAYMENT",
      entityId: payId,
    });
  }

  revalidatePath("/finance");
  revalidatePath(`/jobs/${job.id}`);
  revalidatePath("/jobs");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function verifyCashHandoverAction(formData: FormData) {
  const actor = await requirePermission("finance:reconcile");
  const db = await getDb();

  const paymentId = String(formData.get("paymentId") || "").trim();
  const handoverNote = String(formData.get("handoverNote") || "").trim();

  const existing = (
    await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
  )[0];
  if (!existing) throw new Error("Payment not found.");
  if (
    existing.status !== "CASH_HELD_BY_CLEANER" &&
    existing.status !== "REMITTANCE_PENDING"
  ) {
    throw new Error("This payment is not awaiting cleaner cash handover.");
  }

  const now = new Date().toISOString();
  await db
    .update(payments)
    .set({
      status: "REMITTED",
      handoverVerifiedById: actor.id,
      handoverVerifiedAt: now,
      notes: handoverNote
        ? `${existing.notes ? existing.notes + " | " : ""}Handover verified: ${handoverNote}`
        : existing.notes,
    })
    .where(eq(payments.id, paymentId));

  if (existing.jobId) {
    await recomputeJobPaymentStatus(db, existing.jobId);
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "CASH_HANDOVER_VERIFIED",
    entityType: "PAYMENT",
    entityId: paymentId,
    details: {
      jobId: existing.jobId,
      amount: existing.amount,
      handoverNote,
      verifiedAt: now,
    },
  });

  revalidatePath("/finance");
  if (existing.jobId) revalidatePath(`/jobs/${existing.jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

export async function recordPaymentAdjustmentAction(formData: FormData) {
  const actor = await requirePermission("finance:adjust");
  const db = await getDb();

  const adjustsPaymentId = String(formData.get("adjustsPaymentId") || "").trim();
  const amount = Number(formData.get("amount") || 0);
  const reason = String(formData.get("reason") || "").trim();

  if (!adjustsPaymentId || !Number.isFinite(amount) || amount === 0 || !reason) {
    throw new Error(
      "Original payment ID, non-zero adjustment amount, and reason are required."
    );
  }

  const original = (
    await db
      .select()
      .from(payments)
      .where(eq(payments.id, adjustsPaymentId))
      .limit(1)
  )[0];
  if (!original) throw new Error("Original payment not found.");

  const now = new Date().toISOString();
  const adjId = await nextRecordId(db, "PAYMENT");

  // Append-only adjustment — original payment stays locked and untouched
  await db.insert(payments).values({
    id: adjId,
    jobId: original.jobId,
    leadId: original.leadId,
    kind: "ADJUSTMENT",
    method: original.method === "CASH_TO_CLEANER" ? "CASH_TO_COMPANY" : original.method,
    amount,
    status: "VERIFIED",
    reference: `ADJ-OF-${original.id}`,
    notes: `Adjustment for ${original.id}: ${reason}`,
    isLocked: true,
    adjustsPaymentId: original.id,
    recordedById: actor.id,
    recordedAt: now,
  });

  if (original.jobId) {
    await recomputeJobPaymentStatus(db, original.jobId);
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "PAYMENT_ADJUSTMENT_LOGGED",
    entityType: "PAYMENT",
    entityId: adjId,
    details: { adjustsPaymentId: original.id, amount, reason },
  });

  revalidatePath("/finance");
  if (original.jobId) revalidatePath(`/jobs/${original.jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

export async function markCommissionPaidAction(formData: FormData) {
  const actor = await requirePermission("commissions:manage");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) throw new Error("Job not found.");

  await db
    .update(jobs)
    .set({ commissionPaid: true, updatedAt: new Date().toISOString() })
    .where(eq(jobs.id, jobId));

  await logAudit(db, {
    actorId: actor.id,
    action: "COMMISSION_MARKED_PAID",
    entityType: "JOB",
    entityId: jobId,
    details: { commissionAmount: job.commissionAmount },
  });

  revalidatePath("/finance");
  revalidatePath("/dashboard");
}

export async function markCommissionEntryPaidAction(formData: FormData) {
  const actor = await requirePermission("commissions:manage");
  const db = await getDb();

  const entryId = String(formData.get("entryId") || "").trim();
  const entry = (
    await db
      .select()
      .from(commissionEntries)
      .where(eq(commissionEntries.id, entryId))
      .limit(1)
  )[0];
  if (!entry) throw new Error("Commission entry not found.");
  if (entry.status !== "ELIGIBLE") {
    throw new Error(
      "Commission is locked until final payment is checked / verified."
    );
  }

  const now = new Date().toISOString();
  await db
    .update(commissionEntries)
    .set({
      status: "PAID",
      paidById: actor.id,
      paidAt: now,
    })
    .where(eq(commissionEntries.id, entryId));

  await logAudit(db, {
    actorId: actor.id,
    action: "COMMISSION_ENTRY_PAID",
    entityType: "JOB",
    entityId: entry.jobId,
    details: {
      entryId,
      userId: entry.userId,
      role: entry.role,
      amount: entry.amount,
    },
  });

  revalidatePath("/finance");
  revalidatePath("/dashboard");
}
