"use server";

import { revalidatePath } from "next/cache";
import { and, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  cleaners,
  jobDispatchRequests,
  jobPhotos,
  jobs,
  leads,
  payments,
  users,
} from "@/db/schema";
import { requirePermission, requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { syncJobCommissions } from "@/lib/commissions";
import {
  notifyManagersAndOwners,
  sendNotification,
  sendStaffTaskAssignedEmail,
} from "@/lib/notifications";
import {
  buildCleanerAssignedEmail,
  buildPaymentReceivedEmail,
} from "@/lib/titan-smtp";
import { buildPaymentInvoiceAttachment } from "@/lib/quote-pdf";
import { maybeSendJobReviewEmail } from "@/lib/job-review";
import { expirePendingPaymentLinksForEntity } from "@/lib/stripe-checkout";

const VALID_JOB_STATUSES = [
  "BOOKING_CONFIRMED",
  "CLEANER_ASSIGNED",
  "CLEANER_NOTIFIED",
  "CLEANER_ARRIVED",
  "CLEANING_IN_PROGRESS",
  "JOB_COMPLETED",
  "FINAL_PAYMENT_CHECKED",
  "JOB_CLOSED",
] as const;

const CLEANER_ALLOWED_STAGES = [
  "CLEANER_ARRIVED",
  "CLEANING_IN_PROGRESS",
  "JOB_COMPLETED",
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
  let assignedCleanerUserId: string | null = null;
  let assignedCleanerEmail: string | null = null;
  let assignedCleanerName: string | null = null;
  let assignedCleanerPhone: string | null = null;
  if (cleanerId) {
    const cln = (
      await db
        .select()
        .from(cleaners)
        .where(eq(cleaners.id, cleanerId))
        .limit(1)
    )[0];
    if (!cln) throw new Error("Selected cleaner not found.");
    if (!cln.isActive) {
      throw new Error("Only active cleaners can be assigned to a job.");
    }
    if (cln.userId) {
      const linkedUser = (
        await db
          .select({
            isActive: users.isActive,
            mustChangePassword: users.mustChangePassword,
          })
          .from(users)
          .where(eq(users.id, cln.userId))
          .limit(1)
      )[0];
      if (!linkedUser || !linkedUser.isActive || linkedUser.mustChangePassword) {
        throw new Error(
          "Selected cleaner is not active yet (inactive or pending initial password change)."
        );
      }
    }
    assignedCleanerUserId = cln.userId;
    assignedCleanerEmail = cln.email;
    assignedCleanerName = cln.name;
    assignedCleanerPhone = cln.phone;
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

  if (
    assignedCleanerUserId &&
    cleanerId !== existing.cleanerId &&
    assignedCleanerUserId !== actor.id
  ) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: assignedCleanerUserId,
      eventType: "JOB_ASSIGNED",
      title: `Job Assigned to You: ${jobId} (${existing.serviceType})`,
      message: `${actor.name} assigned ${jobId} on ${existing.scheduledDate} ${existing.scheduledTime || ""} at ${existing.serviceAddress}. Payout: A$${Number(payout).toFixed(2)}.`,
      entityType: "JOB",
      entityId: jobId,
    });
  }

  if (cleanerId && cleanerId !== existing.cleanerId) {
    await sendStaffTaskAssignedEmail(db, {
      recipientUserId: assignedCleanerUserId,
      recipientEmail: assignedCleanerEmail,
      recipientName: assignedCleanerName,
      taskType: "Job Assigned to You",
      taskTitle: `${existing.serviceType} (${jobId})`,
      taskRef: jobId,
      summary: `Location: ${existing.serviceAddress}. Your Payout: A$${Number(payout).toFixed(2)}. Open the Cleaner Portal to view client details and update job progress.`,
      scheduleOrDue: `${existing.scheduledDate} ${existing.scheduledTime || ""}`.trim(),
      assignedBy: actor.name,
      directPath: "/cleaner",
      ctaLabel: "Open Cleaner Portal",
      entityType: "JOB",
      entityId: jobId,
    });

    // Email the customer with their assigned cleaner's details (non-fatal if SMTP fails)
    try {
      const lead = (
        await db
          .select()
          .from(leads)
          .where(eq(leads.id, existing.leadId))
          .limit(1)
      )[0];
      if (lead?.email && assignedCleanerName) {
        const emailContent = buildCleanerAssignedEmail({
          customerName: lead.customerName,
          jobId,
          cleanerName: assignedCleanerName,
          cleanerPhone: assignedCleanerPhone,
          serviceType: existing.serviceType,
          scheduledDate: existing.scheduledDate,
          scheduledTime: existing.scheduledTime,
          serviceAddress: existing.serviceAddress,
        });
        await sendNotification(db, {
          channel: "EMAIL",
          recipientContact: lead.email,
          eventType: "CLEANER_ASSIGNED_EMAIL",
          title: emailContent.subject,
          message: emailContent.text,
          html: emailContent.html,
          entityType: "JOB",
          entityId: jobId,
        });
      }
    } catch {
      // Non-fatal: cleaner assignment is already committed
    }
  }

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/cleaner");
  revalidatePath("/notifications");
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

  // Enforce accounting rule: cannot verify final payment or close a job while cleaner still holds unremitted cash
  if (
    (status === "FINAL_PAYMENT_CHECKED" || status === "JOB_CLOSED") &&
    (existing.paymentStatus === "CASH_HELD_BY_CLEANER" ||
      existing.paymentStatus === "REMITTANCE_PENDING")
  ) {
    throw new Error(
      "Cannot mark final payment checked or close job while cash is still held by cleaner. Verify daily handover in Finance first."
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

  // Unlock commissions if job reached Final payment checked / Job closed
  await syncJobCommissions(db, jobId);

  // Automatically email the customer a review request when the job is completed/closed
  if (status === "JOB_COMPLETED" || status === "JOB_CLOSED") {
    await maybeSendJobReviewEmail(db, jobId);
  }

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

// 1. Sales Rep sends a job dispatch request to Manager / Owner
export async function requestJobDispatchAction(formData: FormData) {
  const actor = await requirePermission("jobs:request_dispatch");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const preferredCleanerId =
    String(formData.get("preferredCleanerId") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) throw new Error("Job not found.");

  const reqId = await nextRecordId(db, "DISPATCH_REQ");
  const now = new Date().toISOString();

  await db.insert(jobDispatchRequests).values({
    id: reqId,
    jobId,
    requestedById: actor.id,
    preferredCleanerId,
    notes,
    status: "PENDING",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "JOB_DISPATCH_REQUESTED",
    entityType: "JOB",
    entityId: jobId,
    details: { requestId: reqId, preferredCleanerId, notes },
  });

  await notifyManagersAndOwners(db, {
    eventType: "DISPATCH_REQUEST",
    title: `Dispatch Request ${reqId} for ${jobId}`,
    message: `${actor.name} requested cleaner dispatch for ${jobId}${notes ? `: "${notes}"` : "."}`,
    entityType: "JOB",
    entityId: jobId,
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

// 2. Owner or Manager sends/offers a job to a Cleaner (optionally fulfilling a Sales Rep request)
export async function sendJobOfferToCleanerAction(formData: FormData) {
  const actor = await requirePermission("jobs:dispatch");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const cleanerId = String(formData.get("cleanerId") || "").trim();
  const requestId = String(formData.get("requestId") || "").trim() || null;
  const cleanerPayoutOverride = formData.get("cleanerPayoutAmount");

  if (!jobId || !cleanerId) {
    throw new Error("Both job and cleaner are required to send a job offer.");
  }

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) throw new Error("Job not found.");

  const cln = (
    await db
      .select()
      .from(cleaners)
      .where(eq(cleaners.id, cleanerId))
      .limit(1)
  )[0];
  if (!cln) throw new Error("Cleaner not found.");
  if (!cln.isActive) {
    throw new Error("Only active cleaners can receive job offers.");
  }
  if (cln.userId) {
    const linkedUser = (
      await db
        .select({
          isActive: users.isActive,
          mustChangePassword: users.mustChangePassword,
        })
        .from(users)
        .where(eq(users.id, cln.userId))
        .limit(1)
    )[0];
    if (!linkedUser || !linkedUser.isActive || linkedUser.mustChangePassword) {
      throw new Error(
        "Selected cleaner is not active yet (inactive or pending initial password change)."
      );
    }
  }

  let payout = job.cleanerPayoutAmount;
  if (cleanerPayoutOverride && String(cleanerPayoutOverride).trim() !== "") {
    payout = Number(cleanerPayoutOverride);
  } else if (cln.rateType === "PERCENTAGE") {
    payout = Number(((job.totalAmount * cln.agreedRate) / 100).toFixed(2));
  } else {
    payout = cln.agreedRate;
  }

  const now = new Date().toISOString();

  await db
    .update(jobs)
    .set({
      offeredCleanerId: cleanerId,
      offerStatus: "PENDING_CLEANER",
      offeredById: actor.id,
      offeredAt: now,
      cleanerResponseAt: null,
      cleanerDeclineReason: null,
      cleanerPayoutAmount: Number.isFinite(payout) ? payout : 0,
      updatedAt: now,
    })
    .where(eq(jobs.id, jobId));

  if (requestId) {
    await db
      .update(jobDispatchRequests)
      .set({
        status: "DISPATCHED",
        handledById: actor.id,
        handledAt: now,
      })
      .where(eq(jobDispatchRequests.id, requestId));
  } else {
    await db
      .update(jobDispatchRequests)
      .set({
        status: "DISPATCHED",
        handledById: actor.id,
        handledAt: now,
      })
      .where(
        and(
          eq(jobDispatchRequests.jobId, jobId),
          eq(jobDispatchRequests.status, "PENDING")
        )
      );
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "JOB_OFFERED_TO_CLEANER",
    entityType: "JOB",
    entityId: jobId,
    details: { cleanerId, cleanerName: cln.name, payout, requestId },
  });

  // Automated Cleaner Notifications (In-App + WhatsApp/SMS queue)
  if (cln.userId) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: cln.userId,
      eventType: "CLEANER_JOB_OFFER",
      title: `New Job Offer: ${jobId} (${job.serviceType})`,
      message: `${job.scheduledDate} ${job.scheduledTime || ""} at ${job.serviceAddress}. Payout: $${Number(payout).toFixed(2)}. Open Cleaner Portal to Accept or Decline.`,
      entityType: "JOB",
      entityId: jobId,
    });
  }
  await sendNotification(db, {
    channel: "WHATSAPP",
    recipientContact: cln.phone,
    eventType: "CLEANER_JOB_OFFER",
    title: `New Job Offer: ${jobId}`,
    message: `Hi ${cln.name}, you have a new ${job.serviceType} offer on ${job.scheduledDate} at ${job.serviceAddress} ($${Number(payout).toFixed(2)}). Reply or open the Cleaner Portal to Accept/Decline.`,
    entityType: "JOB",
    entityId: jobId,
  });

  // Email cleaner from no-reply@squeakycrm.com with direct link to Accept/Decline in Cleaner Portal
  await sendStaffTaskAssignedEmail(db, {
    recipientUserId: cln.userId,
    recipientEmail: cln.email,
    recipientName: cln.name,
    taskType: "New Job Offer",
    taskTitle: `${job.serviceType} (${jobId})`,
    taskRef: jobId,
    summary: `Location: ${job.serviceAddress}. Your Payout: A$${Number(payout).toFixed(2)}. Open the Cleaner Portal to view full job card details and Accept or Decline.`,
    scheduleOrDue: `${job.scheduledDate} ${job.scheduledTime || ""}`.trim(),
    assignedBy: actor.name,
    directPath: "/cleaner",
    ctaLabel: "Open Job Offer in Cleaner Portal",
    entityType: "JOB",
    entityId: jobId,
  });

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/cleaner");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

// 3. Owner or Manager rejects a Sales Rep dispatch request
export async function rejectDispatchRequestAction(formData: FormData) {
  const actor = await requirePermission("jobs:dispatch");
  const db = await getDb();

  const requestId = String(formData.get("requestId") || "").trim();
  const req = (
    await db
      .select()
      .from(jobDispatchRequests)
      .where(eq(jobDispatchRequests.id, requestId))
      .limit(1)
  )[0];
  if (!req) throw new Error("Dispatch request not found.");

  const now = new Date().toISOString();
  await db
    .update(jobDispatchRequests)
    .set({
      status: "REJECTED",
      handledById: actor.id,
      handledAt: now,
    })
    .where(eq(jobDispatchRequests.id, requestId));

  await logAudit(db, {
    actorId: actor.id,
    action: "JOB_DISPATCH_REQUEST_REJECTED",
    entityType: "JOB",
    entityId: req.jobId,
    details: { requestId },
  });

  revalidatePath(`/jobs/${req.jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

// 4. Cleaner Accepts or Declines an offered job
export async function respondToJobOfferAction(formData: FormData) {
  const actor = await requirePermission("cleaner:portal");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const decision = String(formData.get("decision") || "").trim(); // ACCEPT | DECLINE
  const declineReason =
    String(formData.get("declineReason") || "").trim() || null;

  if (decision !== "ACCEPT" && decision !== "DECLINE") {
    throw new Error("Invalid decision. Must be ACCEPT or DECLINE.");
  }

  const myCleaners = await db
    .select()
    .from(cleaners)
    .where(eq(cleaners.userId, actor.id))
    .limit(1);

  const myCleaner = myCleaners[0];
  if (!myCleaner) {
    throw new Error("No cleaner profile is linked to your account.");
  }

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) throw new Error("Job not found.");

  if (
    job.offeredCleanerId !== myCleaner.id ||
    job.offerStatus !== "PENDING_CLEANER"
  ) {
    throw new Error("This job is not currently offered to you.");
  }

  const now = new Date().toISOString();

  if (decision === "ACCEPT") {
    const nextStatus =
      job.status === "BOOKING_CONFIRMED" ? "CLEANER_ASSIGNED" : job.status;

    // Atomic conditional update prevents race conditions & double-accept bugs
    const claimed = await db
      .update(jobs)
      .set({
        cleanerId: myCleaner.id,
        offerStatus: "ACCEPTED",
        status: nextStatus,
        cleanerResponseAt: now,
        cleanerDeclineReason: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.offeredCleanerId, myCleaner.id),
          eq(jobs.offerStatus, "PENDING_CLEANER")
        )
      )
      .returning({ id: jobs.id });

    if (claimed.length === 0) {
      throw new Error(
        "This job offer was already responded to or reassigned. Refreshing your jobs..."
      );
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_OFFER_ACCEPTED",
      entityType: "JOB",
      entityId: jobId,
      details: { cleanerId: myCleaner.id, cleanerName: myCleaner.name },
    });

    await notifyManagersAndOwners(db, {
      eventType: "CLEANER_ACCEPTED",
      title: `Cleaner Accepted ${jobId}`,
      message: `${myCleaner.name} accepted ${jobId} (${job.scheduledDate}).`,
      entityType: "JOB",
      entityId: jobId,
    });

    // Email the customer via Titan SMTP that their cleaner is assigned (non-fatal if SMTP transiently fails)
    try {
      const lead = (
        await db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1)
      )[0];
      if (lead?.email) {
        const emailContent = buildCleanerAssignedEmail({
          customerName: lead.customerName,
          jobId,
          cleanerName: myCleaner.name,
          cleanerPhone: myCleaner.phone,
          serviceType: job.serviceType,
          scheduledDate: job.scheduledDate,
          scheduledTime: job.scheduledTime,
          serviceAddress: job.serviceAddress,
        });
        await sendNotification(db, {
          channel: "EMAIL",
          recipientContact: lead.email,
          eventType: "CLEANER_ASSIGNED_EMAIL",
          title: emailContent.subject,
          message: emailContent.text,
          html: emailContent.html,
          entityType: "JOB",
          entityId: jobId,
        });
      }
    } catch {
      // Non-fatal: job acceptance is already committed
    }
  } else {
    const declinedClaim = await db
      .update(jobs)
      .set({
        cleanerId: job.cleanerId === myCleaner.id ? null : job.cleanerId,
        offerStatus: "DECLINED",
        cleanerResponseAt: now,
        cleanerDeclineReason: declineReason || "Declined by cleaner",
        updatedAt: now,
      })
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.offeredCleanerId, myCleaner.id),
          eq(jobs.offerStatus, "PENDING_CLEANER")
        )
      )
      .returning({ id: jobs.id });

    if (declinedClaim.length === 0) {
      throw new Error("This job offer was already responded to or reassigned.");
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_OFFER_DECLINED",
      entityType: "JOB",
      entityId: jobId,
      details: {
        cleanerId: myCleaner.id,
        cleanerName: myCleaner.name,
        reason: declineReason || "Declined by cleaner",
      },
    });

    await notifyManagersAndOwners(db, {
      eventType: "CLEANER_DECLINED",
      title: `Cleaner Declined ${jobId}`,
      message: `${myCleaner.name} declined ${jobId}. Reason: ${declineReason || "None given"}. Please offer to another cleaner.`,
      entityType: "JOB",
      entityId: jobId,
    });
  }

  revalidatePath("/cleaner");
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/dashboard");
}

export async function respondToJobOfferSafeAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  try {
    await respondToJobOfferAction(formData);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not process job response. Please refresh and try again.",
    };
  }
}

// 5. Cleaner updates on-site progress (Cleaner arrives -> Cleaning in progress -> Job completed)
// Enforces payment verification (Hand Cash or Stripe) before allowing JOB_COMPLETED
export async function cleanerUpdateJobProgressAction(formData: FormData) {
  const actor = await requireUser();
  const canManageAllJobs =
    hasPermission(actor, "jobs:manage") ||
    actor.groups.includes("OWNER") ||
    actor.groups.includes("DEVELOPER") ||
    actor.groups.includes("MANAGER");

  if (!hasPermission(actor, "cleaner:portal") && !canManageAllJobs) {
    throw new Error("Forbidden: missing permission to update cleaner job progress.");
  }

  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const nextStatus = String(formData.get("status") || "").trim();
  const autoCloseRequested = String(formData.get("autoClose") || "") === "1";
  const paymentCheckMethod = String(
    formData.get("paymentCheckMethod") || ""
  ).trim(); // HAND_CASH | STRIPE
  const collectedAmount = Number(formData.get("collectedAmount") || 0);
  const paymentReference = String(
    formData.get("paymentReference") || ""
  ).trim();

  if (!(CLEANER_ALLOWED_STAGES as readonly string[]).includes(nextStatus)) {
    throw new Error("Invalid cleaner progress stage.");
  }

  const myCleaner = (
    await db
      .select()
      .from(cleaners)
      .where(eq(cleaners.userId, actor.id))
      .limit(1)
  )[0];
  if (!myCleaner && !canManageAllJobs) {
    throw new Error("No cleaner profile is linked to your account.");
  }

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job || (!canManageAllJobs && job.cleanerId !== myCleaner?.id)) {
    throw new Error("This job is not assigned to you.");
  }

  const cleanerLabel = myCleaner?.name || actor.name;
  const cleanerRefId = myCleaner?.id || job.cleanerId || actor.id;

  const now = new Date().toISOString();
  let nextPaymentStatus = job.paymentStatus;

  // Enforce at least 1 BEFORE cleaning photo before starting cleaning
  if (nextStatus === "CLEANING_IN_PROGRESS") {
    const beforePhotos = await db
      .select({ id: jobPhotos.id })
      .from(jobPhotos)
      .where(and(eq(jobPhotos.jobId, job.id), eq(jobPhotos.phase, "BEFORE")))
      .limit(1);
    if (beforePhotos.length === 0) {
      throw new Error(
        `Please take and upload at least 1 Before Cleaning photo for ${job.id} before starting cleaning.`
      );
    }
  }

  // Enforce BEFORE & AFTER photos + payment check before finishing the job
  if (nextStatus === "JOB_COMPLETED") {
    const photos = await db
      .select({ phase: jobPhotos.phase })
      .from(jobPhotos)
      .where(eq(jobPhotos.jobId, job.id));

    const hasBefore = photos.some((p) => p.phase === "BEFORE");
    const hasAfter = photos.some((p) => p.phase === "AFTER");

    if (!hasBefore || !hasAfter) {
      throw new Error(
        `Before and After work photos are required before finishing ${job.id} (Before: ${hasBefore ? "OK" : "Missing"}, After: ${hasAfter ? "OK" : "Missing"}).`
      );
    }

    const existingPayments = await db
      .select()
      .from(payments)
      .where(or(eq(payments.jobId, job.id), eq(payments.leadId, job.leadId)));

    const alreadyRecorded = existingPayments.reduce(
      (sum, p) => sum + p.amount,
      0
    );
    const remainingBalance = Math.max(
      0,
      Number((job.totalAmount - alreadyRecorded).toFixed(2))
    );

    if (remainingBalance <= 0) {
      const hasCashHeld = existingPayments.some(
        (p) =>
          p.status === "CASH_HELD_BY_CLEANER" ||
          p.status === "REMITTANCE_PENDING"
      );
      nextPaymentStatus = hasCashHeld ? "CASH_HELD_BY_CLEANER" : "FULLY_PAID";
    } else {
      if (
        paymentCheckMethod !== "HAND_CASH" &&
        paymentCheckMethod !== "SQUARE" &&
        paymentCheckMethod !== "STRIPE"
      ) {
        throw new Error(
          `Payment verification required before finishing ${job.id}: confirm Hand Cash or Square for the remaining A$${remainingBalance.toFixed(2)}.`
        );
      }

      if (!Number.isFinite(collectedAmount) || collectedAmount < remainingBalance) {
        throw new Error(
          `Verified amount (A$${collectedAmount.toFixed(2)}) must cover the remaining balance of A$${remainingBalance.toFixed(2)}.`
        );
      }

      if (
        (paymentCheckMethod === "SQUARE" || paymentCheckMethod === "STRIPE") &&
        !paymentReference
      ) {
        throw new Error(
          "Please enter the Square transaction / receipt reference to verify online payment before completing the job."
        );
      }

      const payId = await nextRecordId(db, "PAYMENT");
      const isHandCash = paymentCheckMethod === "HAND_CASH";

      await db.insert(payments).values({
        id: payId,
        jobId: job.id,
        leadId: job.leadId,
        kind: "BALANCE",
        method: isHandCash ? "CASH_TO_CLEANER" : "ONLINE",
        amount: collectedAmount,
        status: isHandCash ? "CASH_HELD_BY_CLEANER" : "VERIFIED",
        reference:
          paymentReference || (isHandCash ? "HAND-CASH-ON-SITE" : "SQUARE"),
        notes: isHandCash
          ? `Verified by cleaner ${cleanerLabel} on site (Hand Cash). Pending daily handover.`
          : `Verified by cleaner ${cleanerLabel} on site (Square: ${paymentReference}).`,
        isLocked: true,
        recordedById: actor.id,
        recordedAt: now,
      });

      const hasCashHeld =
        isHandCash ||
        existingPayments.some(
          (p) =>
            p.status === "CASH_HELD_BY_CLEANER" ||
            p.status === "REMITTANCE_PENDING"
        );
      nextPaymentStatus = hasCashHeld ? "CASH_HELD_BY_CLEANER" : "FULLY_PAID";

      await logAudit(db, {
        actorId: actor.id,
        action: "CLEANER_PAYMENT_VERIFIED",
        entityType: "PAYMENT",
        entityId: payId,
        details: {
          jobId: job.id,
          cleanerId: cleanerRefId,
          paymentCheckMethod,
          amount: collectedAmount,
          reference: paymentReference || "HAND-CASH-ON-SITE",
        },
      });

      await notifyManagersAndOwners(db, {
        eventType: isHandCash ? "CASH_HANDOVER_REMINDER" : "PAYMENT_RECEIVED",
        title: isHandCash
          ? `Job ${job.id} Completed — A$${collectedAmount.toFixed(2)} Hand Cash Held`
          : `Job ${job.id} Completed — A$${collectedAmount.toFixed(2)} Square Verified`,
        message: isHandCash
          ? `${cleanerLabel} verified A$${collectedAmount.toFixed(2)} hand cash on site and completed ${job.id}. Verify daily handover in Finance.`
          : `${cleanerLabel} verified Square payment (${paymentReference}) of A$${collectedAmount.toFixed(2)} and completed ${job.id}.`,
        entityType: "JOB",
        entityId: job.id,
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
          serviceType: job.serviceType,
          notes: lead.notes,
          amount: collectedAmount,
          jobTotal: job.totalAmount,
          paymentKind: "BALANCE",
          paymentMethod: isHandCash ? "HAND_CASH" : "ONLINE",
          reference: paymentReference || (isHandCash ? "HAND-CASH-ON-SITE" : "SQUARE"),
          cleanerName: isHandCash ? cleanerLabel : null,
        });
        const attachments = await buildPaymentInvoiceAttachment({
          invoiceNumber: `INV-${payId}`,
          customerName: lead.customerName,
          customerEmail: lead.email,
          customerPhone: lead.phone,
          serviceType: job.serviceType,
          serviceAddress: job.serviceAddress,
          notes: lead.notes,
          jobId: job.id,
          leadId: job.leadId,
          amountPaid: collectedAmount,
          jobTotal: job.totalAmount,
          paymentKind: "BALANCE",
          paymentMethod: isHandCash ? "HAND_CASH" : "ONLINE",
          reference: paymentReference || (isHandCash ? "HAND-CASH-ON-SITE" : "SQUARE"),
          paidAt: now,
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
          senderProfile: "SALES",
          attachments,
        });
      }
    }
  }

  const finalStatus =
    nextStatus === "JOB_COMPLETED" &&
    autoCloseRequested &&
    nextPaymentStatus === "FULLY_PAID"
      ? "JOB_CLOSED"
      : nextStatus;

  await db
    .update(jobs)
    .set({
      status: finalStatus,
      paymentStatus: nextPaymentStatus,
      updatedAt: now,
    })
    .where(eq(jobs.id, jobId));

  await syncJobCommissions(db, jobId);

  // If paid in full (including Hand Cash), expire any open Square balance QR/links immediately
  if (nextPaymentStatus === "FULLY_PAID" || nextPaymentStatus === "CASH_HELD_BY_CLEANER") {
    await expirePendingPaymentLinksForEntity(db, {
      jobId,
      purpose: "BALANCE",
    });
  }

  // Automatically send Google review request email when cleaner completes/closes the job
  if (finalStatus === "JOB_COMPLETED" || finalStatus === "JOB_CLOSED") {
    await maybeSendJobReviewEmail(db, jobId);
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_JOB_STAGE_UPDATED",
    entityType: "JOB",
    entityId: jobId,
    details: {
      cleanerId: cleanerRefId,
      fromStatus: job.status,
      toStatus: finalStatus,
      paymentStatus: nextPaymentStatus,
      autoClosed: finalStatus === "JOB_CLOSED",
    },
  });

  revalidatePath("/cleaner");
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/finance");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function cleanerFinishJobSafeAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  try {
    await cleanerUpdateJobProgressAction(formData);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not complete job.",
    };
  }
}
