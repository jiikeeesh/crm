"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  cleaners,
  jobDispatchRequests,
  jobExtraServices,
  jobPhotos,
  jobs,
  leads,
  payments,
  userGroups,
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
  buildBankTransferInvoiceEmail,
  buildCleanerAssignedEmail,
  buildFinalJobInvoiceEmail,
  buildPaymentReceivedEmail,
} from "@/lib/titan-smtp";
import {
  buildFinalJobInvoiceAttachment,
  buildPaymentInvoiceAttachment,
  type FinalInvoiceCustomItem,
} from "@/lib/quote-pdf";
import { maybeSendJobReviewEmail } from "@/lib/job-review";
import { upsertDepositInvoice, upsertFinalInvoice } from "@/lib/crm-invoices";
import { expirePendingPaymentLinksForEntity } from "@/lib/stripe-checkout";
import { lookupWebsiteItemPriceExGst } from "@/lib/website-price-catalog";
import { parseCalendarDateIso } from "@/lib/format";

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
  const channel = String(formData.get("channel") || "SMS").trim();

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
  revalidatePath("/cleaner");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
}

export async function updateJobStatusAction(formData: FormData) {
  const actor = await requirePermission("jobs:manage");
  const db = await getDb();

  const jobId = String(formData.get("jobId") || "").trim();
  const status = String(formData.get("status") || "").trim();
  const notes = String(formData.get("notes") || "").trim();
  const rawScheduledDate = String(formData.get("scheduledDate") || "").trim();
  const rawScheduledTime = String(formData.get("scheduledTime") || "").trim();
  const parsedScheduledDate = rawScheduledDate
    ? parseCalendarDateIso(rawScheduledDate) || rawScheduledDate
    : null;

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
      scheduledDate: parsedScheduledDate || existing.scheduledDate,
      scheduledTime: rawScheduledTime || existing.scheduledTime,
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
  revalidatePath("/cleaner");
  revalidatePath("/calendar");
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
  revalidatePath("/cleaner");
  revalidatePath("/calendar");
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

  // Automated Cleaner Notifications (In-App + SMS)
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
    channel: "SMS",
    recipientContact: cln.phone,
    eventType: "CLEANER_JOB_OFFER",
    title: `New Job Offer: ${jobId}`,
    message: `Hi ${cln.name}, you have a new ${job.serviceType} offer on ${job.scheduledDate} at ${job.serviceAddress} ($${Number(payout).toFixed(2)}). Open the Cleaner Portal to Accept or Decline.`,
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
  revalidatePath("/cleaner");
  revalidatePath("/calendar");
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

/**
 * Sends (or resends) a customized Final Tax Invoice PDF + email for a job,
 * allowing staff to edit/remove line items for work not done, add Excluded items,
 * and include the client condition acknowledgement disclaimer.
 */
export async function sendCustomFinalJobInvoiceAction(
  formData: FormData
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    if (
      !hasPermission(actor, "jobs:manage") &&
      !hasPermission(actor, "finance:view") &&
      !hasPermission(actor, "invoices:manage")
    ) {
      return {
        ok: false,
        error: "You do not have permission to send Final Tax Invoices.",
      };
    }

    const db = await getDb();
    const jobId = String(formData.get("jobId") || "").trim();
    const itemsJson = String(formData.get("itemsJson") || "[]");
    const excludedText = String(formData.get("excludedText") || "");
    const clientDisclaimer = String(formData.get("clientDisclaimer") || "").trim();
    const requestedDocTitle = String(formData.get("docTitle") || "").trim();
    const docTitle =
      requestedDocTitle === "Updated Quote" ? "Updated Quote" : "Tax Invoice";

    if (!jobId) return { ok: false, error: "Job ID is required." };

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
    )[0];
    if (!job) return { ok: false, error: "Job not found." };

    const lead = (
      await db.select().from(leads).where(eq(leads.id, job.leadId)).limit(1)
    )[0];
    const customerEmail = (lead?.email || "").trim();
    if (!customerEmail || !customerEmail.includes("@")) {
      return {
        ok: false,
        error: "Customer email address is missing on the linked lead.",
      };
    }

    let customLineItems: FinalInvoiceCustomItem[] = [];
    try {
      const parsed = JSON.parse(itemsJson) as FinalInvoiceCustomItem[];
      if (Array.isArray(parsed)) {
        customLineItems = parsed
          .filter((it) => it && typeof it.description === "string" && it.description.trim())
          .map((it) => ({
            description: it.description.trim(),
            subtitle: it.subtitle?.trim() || undefined,
            qty: Math.max(1, Number(it.qty) || 1),
            rateExGst: Number((Number(it.rateExGst) || 0).toFixed(2)),
          }));
      }
    } catch {
      return { ok: false, error: "Invalid line items payload." };
    }

    if (customLineItems.length === 0) {
      return { ok: false, error: "At least one service line item is required." };
    }

    const excludedItems = excludedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const subTotalEx = Number(
      customLineItems
        .reduce((sum, ci) => sum + (ci.qty || 1) * ci.rateExGst, 0)
        .toFixed(2)
    );
    const totalIncl = Number((subTotalEx * 1.1).toFixed(2));

    const jobPayments = await db
      .select()
      .from(payments)
      .where(
        job.leadId
          ? or(eq(payments.jobId, job.id), eq(payments.leadId, job.leadId))
          : eq(payments.jobId, job.id)
      );

    const paymentLines = jobPayments
      .filter((p) => p.amount > 0 && p.kind !== "REFUND")
      .map((p) => ({
        kind: p.kind,
        method: p.method,
        amount: p.amount,
        paidAt: p.recordedAt,
        reference: p.reference,
      }));

    const now = new Date().toISOString();
    const isUpdatedQuote = docTitle === "Updated Quote";

    // Sync job totalAmount if edited on the final invoice / updated quote
    if (totalIncl > 0 && Math.abs(totalIncl - job.totalAmount) > 0.01) {
      await db
        .update(jobs)
        .set({ totalAmount: totalIncl, updatedAt: now })
        .where(eq(jobs.id, job.id));
    }

    // Only allocate & store an ATO Invoice Number for real Tax Invoices (never for Quotes!)
    let docRefNumber = isUpdatedQuote
      ? job.leadId || job.id
      : `INV-${job.id}`;

    if (!isUpdatedQuote) {
      try {
        const totalPaidSoFar = Number(
          paymentLines.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
        );
        const savedInv = await upsertFinalInvoice(db, {
          jobId: job.id,
          leadId: job.leadId,
          customerName: lead?.customerName || "Valued Customer",
          customerEmail,
          customerPhone: lead?.phone ?? null,
          serviceAddress: job.serviceAddress,
          serviceType: job.serviceType,
          preferredDate: job.scheduledDate,
          totalIncGst: totalIncl,
          amountPaid: totalPaidSoFar,
          lineItems: customLineItems.map((ci) => ({
            description: ci.description,
            qty: ci.qty ?? 1,
            rateExGst: ci.rateExGst,
            note: ci.subtitle,
          })),
          status: totalIncl - totalPaidSoFar <= 0.01 ? "PAID" : "ISSUED",
          notes: lead?.notes || job.notes || null,
          lastSentTo: customerEmail,
          actorId: actor.id,
        });
        docRefNumber = savedInv.invoiceNumber;
      } catch {
        // Non-fatal
      }
    }

    const emailContent = buildFinalJobInvoiceEmail({
      customerName: lead?.customerName || "Valued Customer",
      invoiceNumber: docRefNumber,
      jobId: job.id,
      serviceType: job.serviceType,
      serviceAddress: job.serviceAddress,
      notes: lead?.notes || job.notes || null,
      jobTotal: totalIncl,
      payments: paymentLines,
      customLineItems,
      excludedItems,
      clientDisclaimer: clientDisclaimer || null,
      isQuote: isUpdatedQuote,
    });

    const attachments = await buildFinalJobInvoiceAttachment({
      invoiceNumber: docRefNumber,
      jobId: job.id,
      leadId: job.leadId,
      customerName: lead?.customerName || "Valued Customer",
      customerEmail,
      customerPhone: lead?.phone || null,
      serviceType: job.serviceType,
      serviceAddress: job.serviceAddress,
      scheduledDate: job.scheduledDate,
      notes: lead?.notes || job.notes || null,
      jobTotal: totalIncl,
      payments: paymentLines,
      issuedAt: now,
      customLineItems,
      excludedItems,
      clientDisclaimer: clientDisclaimer || null,
      docTitle,
    });

    const subjectOverride =
      docTitle === "Updated Quote"
        ? emailContent.subject.replace(
            "Final Tax Invoice & Payment Summary",
            "Updated Cleaning Quote & Balance Summary"
          )
        : emailContent.subject;

    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: customerEmail,
      eventType:
        docTitle === "Updated Quote"
          ? "JOB_UPDATED_QUOTE_EMAIL"
          : "JOB_FINAL_INVOICE_EMAIL",
      title: subjectOverride,
      message: emailContent.text,
      html: emailContent.html,
      entityType: "JOB",
      entityId: job.id,
      senderProfile: "SALES",
      attachments,
    });

    await logAudit(db, {
      actorId: actor.id,
      action:
        docTitle === "Updated Quote"
          ? "JOB_UPDATED_QUOTE_SENT"
          : "CUSTOM_FINAL_INVOICE_SENT",
      entityType: "JOB",
      entityId: job.id,
      details: {
        reference: docRefNumber,
        docTitle,
        customerEmail,
        totalIncl,
        itemCount: customLineItems.length,
        excludedCount: excludedItems.length,
      },
    });

    revalidatePath(`/jobs/${job.id}`);
    revalidatePath("/jobs");
    revalidatePath("/finance");

    return {
      ok: true,
      message: `${docTitle} (${docRefNumber} • A$${totalIncl.toFixed(2)} incl. GST) emailed to ${customerEmail}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not send Final Tax Invoice.",
    };
  }
}

export async function cleanerAddJobServiceAction(input: {
  jobId: string;
  serviceName: string;
  qty: number;
  notes?: string;
}): Promise<{
  ok: boolean;
  status?: "AUTO_PRICED" | "PENDING_PRICE";
  message?: string;
  error?: string;
}> {
  try {
    const actor = await requireUser();
    const canManage = hasPermission(actor, "jobs:manage");
    if (!hasPermission(actor, "cleaner:portal") && !canManage) {
      return { ok: false, error: "Not authorized to add services to jobs." };
    }

    const db = await getDb();
    await db.run(sql`
      CREATE TABLE IF NOT EXISTS job_extra_services (
        id TEXT PRIMARY KEY NOT NULL,
        job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        service_name TEXT NOT NULL,
        qty INTEGER NOT NULL DEFAULT 1,
        unit_price_ex_gst REAL,
        total_incl_gst REAL,
        status TEXT NOT NULL DEFAULT 'PENDING_PRICE',
        notes TEXT,
        requested_by_user_id TEXT NOT NULL REFERENCES users(id),
        requested_by_name TEXT NOT NULL,
        priced_by_user_id TEXT REFERENCES users(id),
        priced_at TEXT,
        created_at TEXT NOT NULL
      )
    `);
    const jobId = String(input.jobId || "").trim();
    const serviceName = String(input.serviceName || "").trim();
    const qty = Math.max(1, Math.min(99, Math.round(Number(input.qty) || 1)));
    const notes = String(input.notes || "").trim() || null;

    if (!jobId) return { ok: false, error: "Job ID is required." };
    if (!serviceName) {
      return { ok: false, error: "Please select or enter a service name." };
    }

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
    )[0];
    if (!job) return { ok: false, error: "Job not found." };

    // Verify cleaner owns this job (unless manager/admin/developer)
    if (!canManage) {
      const cln = (
        await db
          .select()
          .from(cleaners)
          .where(eq(cleaners.userId, actor.id))
          .limit(1)
      )[0];
      if (!cln || job.cleanerId !== cln.id) {
        return {
          ok: false,
          error: "Only the assigned cleaner can add extra services to this job.",
        };
      }
    }

    const lead = job.leadId
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, job.leadId))
            .limit(1)
        )[0]
      : null;

    // Look up official Squeaky Kleaners website price (Excl. GST)
    const sitePriceExGst = lookupWebsiteItemPriceExGst(serviceName);
    const id = await nextRecordId(db, "JOB_EXTRA_SERVICE");
    const now = new Date().toISOString();

    if (sitePriceExGst !== null && sitePriceExGst > 0) {
      const totalExGst = Number((sitePriceExGst * qty).toFixed(2));
      const totalInclGst = Number((totalExGst * 1.1).toFixed(2));
      const nextJobTotal = Number((job.totalAmount + totalInclGst).toFixed(2));

      // Recalculate percentage-based cleaner payout if applicable
      let nextPayout = job.cleanerPayoutAmount;
      if (job.cleanerId) {
        const assignedCleaner = (
          await db
            .select()
            .from(cleaners)
            .where(eq(cleaners.id, job.cleanerId))
            .limit(1)
        )[0];
        if (assignedCleaner && assignedCleaner.rateType === "PERCENTAGE") {
          nextPayout = Number(
            ((nextJobTotal * assignedCleaner.agreedRate) / 100).toFixed(2)
          );
        }
      }

      await db.insert(jobExtraServices).values({
        id,
        jobId: job.id,
        serviceName,
        qty,
        unitPriceExGst: sitePriceExGst,
        totalInclGst,
        status: "AUTO_PRICED",
        notes,
        requestedByUserId: actor.id,
        requestedByName: actor.name,
        pricedByUserId: null,
        pricedAt: now,
        createdAt: now,
      });

      await db
        .update(jobs)
        .set({
          totalAmount: nextJobTotal,
          cleanerPayoutAmount: nextPayout,
          updatedAt: now,
        })
        .where(eq(jobs.id, job.id));

      await logAudit(db, {
        actorId: actor.id,
        action: "JOB_EXTRA_SERVICE_AUTO_ADDED",
        entityType: "JOB",
        entityId: job.id,
        details: {
          extraServiceId: id,
          serviceName,
          qty,
          unitPriceExGst: sitePriceExGst,
          totalInclGst,
          newJobTotal: nextJobTotal,
        },
      });

      // Notify Sales & Admin in-app that an auto-priced extra service was added
      await notifyManagersAndOwners(db, {
        eventType: "JOB_EXTRA_SERVICE_ADDED",
        title: `Extra Service Added (${job.id}): ${qty}x ${serviceName}`,
        message: `${actor.name} added ${qty}x ${serviceName} at official website rate A$${sitePriceExGst.toFixed(2)} ex. GST (+A$${totalInclGst.toFixed(2)} incl. GST). Updated job total: A$${nextJobTotal.toFixed(2)}.`,
        entityType: "JOB",
        entityId: job.id,
        excludeUserId: actor.id,
      });
      if (lead?.leadOwnerId && lead.leadOwnerId !== actor.id) {
        await sendNotification(db, {
          channel: "IN_APP",
          recipientUserId: lead.leadOwnerId,
          eventType: "JOB_EXTRA_SERVICE_ADDED",
          title: `Extra Service Added (${job.id}): ${qty}x ${serviceName}`,
          message: `${actor.name} added ${qty}x ${serviceName} (+A$${totalInclGst.toFixed(2)} incl. GST from website price list). New job total: A$${nextJobTotal.toFixed(2)}.`,
          entityType: "JOB",
          entityId: job.id,
        });
      }

      revalidatePath("/cleaner");
      revalidatePath(`/jobs/${job.id}`);
      revalidatePath("/jobs");
      revalidatePath("/notifications");

      return {
        ok: true,
        status: "AUTO_PRICED",
        message: `Added ${qty}× ${serviceName} automatically at A$${sitePriceExGst.toFixed(2)} ex. GST (+A$${totalInclGst.toFixed(2)} incl. GST). New job total: A$${nextJobTotal.toFixed(2)}.`,
      };
    }

    // Price NOT found on website -> save as PENDING_PRICE and alert Sales + Admin (In-App + Email)
    await db.insert(jobExtraServices).values({
      id,
      jobId: job.id,
      serviceName,
      qty,
      unitPriceExGst: null,
      totalInclGst: null,
      status: "PENDING_PRICE",
      notes,
      requestedByUserId: actor.id,
      requestedByName: actor.name,
      pricedByUserId: null,
      pricedAt: null,
      createdAt: now,
    });

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_EXTRA_SERVICE_PRICE_REQUESTED",
      entityType: "JOB",
      entityId: job.id,
      details: { extraServiceId: id, serviceName, qty, notes },
    });

    // Collect Sales Rep (assigned sales rep, or all active SALES_REP if unassigned) + Admin/Owner/Manager
    const staffGroupRows = await db
      .select({ userId: userGroups.userId, groupId: userGroups.groupId })
      .from(userGroups)
      .where(
        inArray(userGroups.groupId, ["OWNER", "MANAGER", "SALES_REP"])
      );

    const adminAndManagerIds = new Set<string>();
    const allSalesIds = new Set<string>();
    for (const r of staffGroupRows) {
      if (r.groupId === "OWNER" || r.groupId === "MANAGER") {
        adminAndManagerIds.add(r.userId);
      } else if (r.groupId === "SALES_REP") {
        allSalesIds.add(r.userId);
      }
    }

    const targetSalesIds = new Set<string>();
    if (lead?.leadOwnerId) {
      targetSalesIds.add(lead.leadOwnerId);
    }
    if (lead?.convertedById) {
      targetSalesIds.add(lead.convertedById);
    }
    if (targetSalesIds.size === 0) {
      for (const sid of allSalesIds) targetSalesIds.add(sid);
    }

    const allNotifyUserIds = Array.from(
      new Set([...adminAndManagerIds, ...targetSalesIds])
    ).filter((uid) => uid !== actor.id);

    const customerLabel = lead?.customerName || "Customer";
    const summaryText = `Cleaner ${actor.name} added an extra on-site service on ${job.id} (${customerLabel} • ${job.serviceAddress}): ${qty}× ${serviceName}${notes ? ` — Note: ${notes}` : ""}. This service is not on the website price list — please open the job and enter the updated Excl. GST price.`;

    // 1. Send in-app notifications to Sales + Admin/Managers
    for (const uid of allNotifyUserIds) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: uid,
        eventType: "JOB_EXTRA_PRICE_REQUEST",
        title: `Price Needed (${job.id}): ${qty}× ${serviceName}`,
        message: summaryText,
        entityType: "JOB",
        entityId: job.id,
      });
    }

    // 2. Email Sales Rep & Admin/Owner so they can provide the updated price right away
    for (const uid of allNotifyUserIds) {
      await sendStaffTaskAssignedEmail(db, {
        recipientUserId: uid,
        taskType: "Extra Service Price Needed",
        taskTitle: `${qty}× ${serviceName} on ${job.id}`,
        taskRef: job.id,
        summary: summaryText,
        scheduleOrDue: `${job.scheduledDate} ${job.scheduledTime || ""}`.trim(),
        assignedBy: actor.name,
        directPath: `/jobs/${job.id}`,
        ctaLabel: "Set Updated Price",
        entityType: "JOB",
        entityId: job.id,
      });
    }

    revalidatePath("/cleaner");
    revalidatePath(`/jobs/${job.id}`);
    revalidatePath("/jobs");
    revalidatePath("/notifications");

    return {
      ok: true,
      status: "PENDING_PRICE",
      message: `"${serviceName}" is not in the website price list. Request sent to Sales & Admin (in-app + email) to provide the updated price.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not add extra service.",
    };
  }
}

export async function staffPriceJobExtraServiceAction(input: {
  extraServiceId: string;
  unitPriceExGst: number;
}): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    const canPrice =
      hasPermission(actor, "jobs:manage") ||
      hasPermission(actor, "leads:write") ||
      hasPermission(actor, "finance:view") ||
      hasPermission(actor, "invoices:manage");
    if (!canPrice) {
      return { ok: false, error: "Not authorized to price extra services." };
    }

    const db = await getDb();
    const unitPriceExGst = Number(input.unitPriceExGst);
    if (!Number.isFinite(unitPriceExGst) || unitPriceExGst <= 0) {
      return { ok: false, error: "Enter a valid Excl. GST price greater than 0." };
    }

    const extra = (
      await db
        .select()
        .from(jobExtraServices)
        .where(eq(jobExtraServices.id, input.extraServiceId))
        .limit(1)
    )[0];
    if (!extra) return { ok: false, error: "Extra service request not found." };

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, extra.jobId)).limit(1)
    )[0];
    if (!job) return { ok: false, error: "Job not found." };

    const prevInclGst = Number(extra.totalInclGst || 0);
    const totalExGst = Number((unitPriceExGst * extra.qty).toFixed(2));
    const totalInclGst = Number((totalExGst * 1.1).toFixed(2));
    const deltaIncl = Number((totalInclGst - prevInclGst).toFixed(2));
    const nextJobTotal = Math.max(
      0,
      Number((job.totalAmount + deltaIncl).toFixed(2))
    );

    let nextPayout = job.cleanerPayoutAmount;
    let cleanerUserId: string | null = null;
    if (job.cleanerId) {
      const assignedCleaner = (
        await db
          .select()
          .from(cleaners)
          .where(eq(cleaners.id, job.cleanerId))
          .limit(1)
      )[0];
      if (assignedCleaner) {
        cleanerUserId = assignedCleaner.userId;
        if (assignedCleaner.rateType === "PERCENTAGE") {
          nextPayout = Number(
            ((nextJobTotal * assignedCleaner.agreedRate) / 100).toFixed(2)
          );
        }
      }
    }

    const now = new Date().toISOString();
    await db
      .update(jobExtraServices)
      .set({
        unitPriceExGst,
        totalInclGst,
        status: "PRICED_BY_STAFF",
        pricedByUserId: actor.id,
        pricedAt: now,
      })
      .where(eq(jobExtraServices.id, extra.id));

    await db
      .update(jobs)
      .set({
        totalAmount: nextJobTotal,
        cleanerPayoutAmount: nextPayout,
        updatedAt: now,
      })
      .where(eq(jobs.id, job.id));

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_EXTRA_SERVICE_PRICED",
      entityType: "JOB",
      entityId: job.id,
      details: {
        extraServiceId: extra.id,
        serviceName: extra.serviceName,
        qty: extra.qty,
        unitPriceExGst,
        totalInclGst,
        newJobTotal: nextJobTotal,
      },
    });

    // Notify cleaner in-app so they see the updated price & balance right away
    const notifyTarget = cleanerUserId || extra.requestedByUserId;
    if (notifyTarget && notifyTarget !== actor.id) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: notifyTarget,
        eventType: "JOB_EXTRA_PRICE_UPDATED",
        title: `Price Updated (${job.id}): ${extra.qty}× ${extra.serviceName}`,
        message: `${actor.name} set the price for ${extra.qty}× ${extra.serviceName} to A$${unitPriceExGst.toFixed(2)} ex. GST (A$${totalInclGst.toFixed(2)} incl. GST). Updated job total: A$${nextJobTotal.toFixed(2)}.`,
        entityType: "JOB",
        entityId: job.id,
      });
    }

    revalidatePath(`/jobs/${job.id}`);
    revalidatePath("/cleaner");
    revalidatePath("/jobs");
    revalidatePath("/notifications");

    return {
      ok: true,
      message: `Updated "${extra.serviceName}" to A$${unitPriceExGst.toFixed(2)} ex. GST (+A$${totalInclGst.toFixed(2)} incl. GST). Job total is now A$${nextJobTotal.toFixed(2)}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not update service price.",
    };
  }
}

export async function removeJobExtraServiceAction(
  extraServiceId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const actor = await requireUser();
    const canRemove =
      hasPermission(actor, "jobs:manage") ||
      hasPermission(actor, "leads:write") ||
      hasPermission(actor, "finance:view");
    if (!canRemove) {
      return { ok: false, error: "Not authorized to remove extra services." };
    }

    const db = await getDb();
    const extra = (
      await db
        .select()
        .from(jobExtraServices)
        .where(eq(jobExtraServices.id, extraServiceId))
        .limit(1)
    )[0];
    if (!extra) return { ok: false, error: "Extra service not found." };

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, extra.jobId)).limit(1)
    )[0];

    const now = new Date().toISOString();
    await db
      .delete(jobExtraServices)
      .where(eq(jobExtraServices.id, extra.id));

    if (job && extra.totalInclGst && extra.totalInclGst > 0) {
      const nextJobTotal = Math.max(
        0,
        Number((job.totalAmount - extra.totalInclGst).toFixed(2))
      );
      await db
        .update(jobs)
        .set({ totalAmount: nextJobTotal, updatedAt: now })
        .where(eq(jobs.id, job.id));
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_EXTRA_SERVICE_REMOVED",
      entityType: "JOB",
      entityId: extra.jobId,
      details: {
        extraServiceId: extra.id,
        serviceName: extra.serviceName,
        revertedInclGst: extra.totalInclGst || 0,
      },
    });

    revalidatePath(`/jobs/${extra.jobId}`);
    revalidatePath("/cleaner");
    revalidatePath("/jobs");

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not remove extra service.",
    };
  }
}

/**
 * Emails the customer a Final Tax Invoice PDF with Squeaky Kleaners Bank Transfer details.
 * Allowed for assigned Cleaners (via Cleaner Portal) as well as Sales, Manager, Owner, Finance, and Developer.
 */
export async function sendBankTransferFinalInvoiceAction(input: {
  jobId: string;
  amountDueOverride?: number;
}): Promise<{ ok: boolean; emailedTo?: string; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    const canStaffSend =
      hasPermission(actor, "jobs:manage") ||
      hasPermission(actor, "jobs:request_dispatch") ||
      hasPermission(actor, "leads:write") ||
      hasPermission(actor, "finance:view") ||
      hasPermission(actor, "invoices:manage");
    const isCleaner = hasPermission(actor, "cleaner:portal");

    if (!canStaffSend && !isCleaner) {
      return {
        ok: false,
        error: "Not authorized to send bank transfer invoice emails.",
      };
    }

    const db = await getDb();
    const jobId = String(input.jobId || "").trim();
    if (!jobId) return { ok: false, error: "Job ID is required." };

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
    )[0];
    if (!job) return { ok: false, error: "Job not found." };

    if (!canStaffSend) {
      const cln = (
        await db
          .select()
          .from(cleaners)
          .where(eq(cleaners.userId, actor.id))
          .limit(1)
      )[0];
      if (!cln || job.cleanerId !== cln.id) {
        return {
          ok: false,
          error: "Only the assigned cleaner or staff can email this job's invoice.",
        };
      }
    }

    const lead = job.leadId
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, job.leadId))
            .limit(1)
        )[0]
      : null;

    const customerEmail = (lead?.email || "").trim();
    if (!customerEmail || !customerEmail.includes("@")) {
      return {
        ok: false,
        error: "Customer has no valid email address on file.",
      };
    }

    const jobPayments = await db
      .select()
      .from(payments)
      .where(
        job.leadId
          ? or(eq(payments.jobId, job.id), eq(payments.leadId, job.leadId))
          : eq(payments.jobId, job.id)
      );

    const paymentLines = jobPayments
      .filter((p) => p.amount > 0 && p.kind !== "REFUND")
      .map((p) => ({
        kind: p.kind,
        method: p.method,
        amount: p.amount,
        paidAt: p.recordedAt,
        reference: p.reference,
      }));

    const totalPaid = Number(
      paymentLines.reduce((sum, p) => sum + p.amount, 0).toFixed(2)
    );
    const computedRemaining = Math.max(
      0,
      Number((job.totalAmount - totalPaid).toFixed(2))
    );
    const amountDue =
      input.amountDueOverride !== undefined &&
      Number.isFinite(input.amountDueOverride) &&
      input.amountDueOverride > 0
        ? Number(input.amountDueOverride.toFixed(2))
        : computedRemaining;

    const now = new Date().toISOString();
    const invoiceNumber = `INV-${job.id}`;

    const emailContent = buildBankTransferInvoiceEmail({
      customerName: lead?.customerName || "Valued Customer",
      invoiceNumber,
      jobId: job.id,
      serviceType: job.serviceType,
      serviceAddress: job.serviceAddress,
      jobTotal: job.totalAmount,
      amountDue,
      payments: paymentLines,
    });

    // Store / update Final Tax Invoice in Billing & Legal -> Invoices with ATO sequential number
    let storedInvoiceNumber = invoiceNumber;
    try {
      const totalPaidSoFar = Number(
        paymentLines.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
      );
      const savedInv = await upsertFinalInvoice(db, {
        jobId: job.id,
        leadId: job.leadId,
        customerName: lead?.customerName || "Valued Customer",
        customerEmail,
        customerPhone: lead?.phone ?? null,
        serviceAddress: job.serviceAddress,
        serviceType: job.serviceType,
        preferredDate: job.scheduledDate,
        totalIncGst: job.totalAmount,
        amountPaid: totalPaidSoFar,
        paymentMethod: "BANK_TRANSFER",
        status: amountDue <= 0.01 ? "PAID" : "ISSUED",
        notes: lead?.notes || job.notes || null,
        lastSentTo: customerEmail,
        actorId: actor.id,
      });
      storedInvoiceNumber = savedInv.invoiceNumber;
    } catch {
      // Non-fatal
    }

    const attachments = await buildFinalJobInvoiceAttachment({
      invoiceNumber: storedInvoiceNumber,
      jobId: job.id,
      leadId: job.leadId,
      customerName: lead?.customerName || "Valued Customer",
      customerEmail,
      customerPhone: lead?.phone || null,
      serviceType: job.serviceType,
      serviceAddress: job.serviceAddress,
      scheduledDate: job.scheduledDate,
      notes: lead?.notes || job.notes || null,
      jobTotal: job.totalAmount,
      payments: paymentLines,
      issuedAt: now,
    });

    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: customerEmail,
      eventType: "JOB_BANK_TRANSFER_INVOICE_EMAIL",
      title: emailContent.subject,
      message: emailContent.text,
      html: emailContent.html,
      entityType: "JOB",
      entityId: job.id,
      senderProfile: "SALES",
      attachments,
    });

    await logAudit(db, {
      actorId: actor.id,
      action: "BANK_TRANSFER_INVOICE_SENT",
      entityType: "JOB",
      entityId: job.id,
      details: {
        invoiceNumber,
        customerEmail,
        amountDue,
      },
    });

    revalidatePath(`/jobs/${job.id}`);
    revalidatePath("/cleaner");

    return {
      ok: true,
      emailedTo: customerEmail,
      message: `Bank transfer invoice (${invoiceNumber} • A$${amountDue.toFixed(2)} due) emailed to ${customerEmail}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not send bank transfer invoice email.",
    };
  }
}

/**
 * Staff verifies that a customer's Bank Transfer has landed in the company bank account.
 * Records a locked VERIFIED BANK_TRANSFER payment, updates job paymentStatus, expires pending
 * Square links, emails the customer a Paid Tax Invoice receipt, and notifies the cleaner.
 */
export async function verifyBankTransferPaymentAction(input: {
  jobId: string;
  amount: number;
  bankReference: string;
  notes?: string;
}): Promise<{ ok: boolean; paymentId?: string; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    const canVerify =
      hasPermission(actor, "finance:view") ||
      hasPermission(actor, "jobs:manage") ||
      hasPermission(actor, "deposit:verify");
    if (!canVerify) {
      return {
        ok: false,
        error: "You do not have permission to verify bank transfers.",
      };
    }

    const db = await getDb();
    const jobId = String(input.jobId || "").trim();
    const amount = Number(input.amount);
    const bankReference = String(input.bankReference || "").trim();
    const notes = String(input.notes || "").trim();

    if (!jobId) return { ok: false, error: "Job ID is required." };
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Enter a valid bank transfer amount greater than 0." };
    }
    if (!bankReference) {
      return {
        ok: false,
        error: "Please enter the Bank Transfer / Osko reference number.",
      };
    }

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
    )[0];
    if (!job) return { ok: false, error: "Job not found." };

    const existingPayments = await db
      .select()
      .from(payments)
      .where(
        job.leadId
          ? or(eq(payments.jobId, job.id), eq(payments.leadId, job.leadId))
          : eq(payments.jobId, job.id)
      );

    const alreadyPaid = existingPayments.reduce(
      (sum, p) => sum + Number(p.amount || 0),
      0
    );
    const newTotalPaid = Number((alreadyPaid + amount).toFixed(2));
    const isFullyPaid = newTotalPaid + 0.01 >= job.totalAmount;

    const now = new Date().toISOString();
    const payId = await nextRecordId(db, "PAYMENT");

    await db.insert(payments).values({
      id: payId,
      jobId: job.id,
      leadId: job.leadId,
      kind: job.paymentStatus === "UNPAID" ? "DEPOSIT" : "BALANCE",
      method: "BANK_TRANSFER",
      amount: Number(amount.toFixed(2)),
      status: "VERIFIED",
      reference: bankReference,
      notes:
        notes ||
        `Bank transfer verified by ${actor.name} (Ref: ${bankReference}).`,
      isLocked: true,
      recordedById: actor.id,
      recordedAt: now,
    });

    const nextPaymentStatus = isFullyPaid ? "FULLY_PAID" : "DEPOSIT_PAID";
    await db
      .update(jobs)
      .set({
        paymentStatus: nextPaymentStatus,
        updatedAt: now,
      })
      .where(eq(jobs.id, job.id));

    await syncJobCommissions(db, job.id);

    if (isFullyPaid) {
      await expirePendingPaymentLinksForEntity(db, {
        jobId: job.id,
        purpose: "BALANCE",
      });
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "BANK_TRANSFER_VERIFIED",
      entityType: "PAYMENT",
      entityId: payId,
      details: {
        jobId: job.id,
        amount: Number(amount.toFixed(2)),
        bankReference,
        newTotalPaid,
        paymentStatus: nextPaymentStatus,
      },
    });

    // Notify assigned cleaner in-app so they know final payment is cleared
    if (job.cleanerId) {
      const assignedCleaner = (
        await db
          .select({ userId: cleaners.userId })
          .from(cleaners)
          .where(eq(cleaners.id, job.cleanerId))
          .limit(1)
      )[0];
      if (assignedCleaner?.userId && assignedCleaner.userId !== actor.id) {
        await sendNotification(db, {
          channel: "IN_APP",
          recipientUserId: assignedCleaner.userId,
          eventType: "PAYMENT_RECEIVED",
          title: `Bank Transfer Verified (${job.id}) — A$${amount.toFixed(2)}`,
          message: `${actor.name} confirmed bank transfer (Ref: ${bankReference}) of A$${amount.toFixed(2)} for ${job.id}.${isFullyPaid ? " Balance is now $0.00 — ready to finish job!" : ""}`,
          entityType: "JOB",
          entityId: job.id,
        });
      }
    }

    // Email customer confirming bank transfer received + Paid Tax Invoice PDF (non-fatal)
    try {
      const lead = job.leadId
        ? (
            await db
              .select()
              .from(leads)
              .where(eq(leads.id, job.leadId))
              .limit(1)
          )[0]
        : null;
      const isDepositPay = job.paymentStatus === "UNPAID";
      let atoInvoiceNumber = `INV-${payId}`;
      try {
        if (isDepositPay) {
          const savedInv = await upsertDepositInvoice(db, {
            leadId: job.leadId,
            jobId: job.id,
            paymentId: payId,
            customerName: lead?.customerName || "Valued Customer",
            customerEmail: lead?.email ?? null,
            customerPhone: lead?.phone ?? null,
            serviceAddress: job.serviceAddress,
            serviceType: job.serviceType,
            preferredDate: job.scheduledDate,
            depositAmountIncGst: Number(amount.toFixed(2)),
            paymentMethod: "BANK_TRANSFER",
            paidAt: now,
            status: "PAID",
            notes: lead?.notes || job.notes || null,
            actorId: actor.id,
          });
          atoInvoiceNumber = savedInv.invoiceNumber;
        } else {
          const allJobPays = await db
            .select()
            .from(payments)
            .where(eq(payments.jobId, job.id));
          const totalPaidNow = Number(
            allJobPays.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
          );
          const savedInv = await upsertFinalInvoice(db, {
            jobId: job.id,
            leadId: job.leadId,
            paymentId: payId,
            customerName: lead?.customerName || "Valued Customer",
            customerEmail: lead?.email ?? null,
            customerPhone: lead?.phone ?? null,
            serviceAddress: job.serviceAddress,
            serviceType: job.serviceType,
            preferredDate: job.scheduledDate,
            totalIncGst: job.totalAmount,
            amountPaid: totalPaidNow,
            paymentMethod: "BANK_TRANSFER",
            paidAt: isFullyPaid ? now : null,
            status: isFullyPaid ? "PAID" : "ISSUED",
            notes: lead?.notes || job.notes || null,
            lastSentTo: lead?.email ?? null,
            actorId: actor.id,
          });
          atoInvoiceNumber = savedInv.invoiceNumber;
        }
      } catch {
        // Non-fatal
      }

      if (lead?.email) {
        const emailContent = buildPaymentReceivedEmail({
          customerName: lead.customerName,
          jobId: job.id,
          leadId: job.leadId,
          serviceType: job.serviceType,
          notes: lead.notes,
          amount: Number(amount.toFixed(2)),
          jobTotal: job.totalAmount,
          paymentKind: isDepositPay ? "DEPOSIT" : "BALANCE",
          paymentMethod: "BANK_TRANSFER",
          reference: bankReference,
        });
        const attachments = await buildPaymentInvoiceAttachment({
          invoiceNumber: atoInvoiceNumber,
          customerName: lead.customerName,
          customerEmail: lead.email,
          customerPhone: lead.phone,
          serviceType: job.serviceType,
          serviceAddress: job.serviceAddress,
          notes: lead.notes,
          jobId: job.id,
          leadId: job.leadId,
          amountPaid: Number(amount.toFixed(2)),
          jobTotal: job.totalAmount,
          paymentKind: job.paymentStatus === "UNPAID" ? "DEPOSIT" : "BALANCE",
          paymentMethod: "BANK_TRANSFER",
          reference: bankReference,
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
    } catch {
      // Non-fatal: payment is already verified and recorded
    }

    revalidatePath(`/jobs/${job.id}`);
    revalidatePath("/jobs");
    revalidatePath("/finance");
    revalidatePath("/cleaner");
    revalidatePath("/notifications");

    return {
      ok: true,
      paymentId: payId,
      message: `Bank transfer of A$${amount.toFixed(2)} (Ref: ${bankReference}) verified and recorded as ${payId}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not verify bank transfer.",
    };
  }
}
