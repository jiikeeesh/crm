"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { jobs, leadActivities, leads, payments, userGroups, users } from "@/db/schema";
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
  buildLeadInquiryThankYouEmail,
  buildLeadQuoteInvoiceEmail,
  buildPaymentReceivedEmail,
} from "@/lib/titan-smtp";
import {
  buildPaymentInvoiceAttachment,
  generateLeadQuoteInvoicePdf,
} from "@/lib/quote-pdf";
import { maybeAutoSendLeadQuote } from "@/lib/auto-quote";
import { sendLeadThankYouSms, sendQuoteSentSms } from "@/lib/sms-automation";
import { syncSquareModeFromDb } from "@/lib/square-mode";
import { fetchStripeInvoiceById } from "@/lib/stripe-invoices";
import {
  extractPreferredDateIso,
  getSydneyTodayIso,
  parseCalendarDateIso,
} from "@/lib/format";
import { parseQuoteScopeDetails } from "@/lib/quote-scope";
import {
  getAllowedShiftOptions,
  getDefaultShiftOption,
  isDeveloperUser,
  isManagerOrOwner,
  resolveUserShift,
} from "@/lib/shift-handoff";

const ALLOWED_MANUAL_STATUSES = [
  "NEW",
  "CONTACTED",
  "FOLLOW_UP",
  "QUOTED",
  "DEPOSIT_PENDING",
  "LOST",
] as const;

export async function createLeadAction(formData: FormData) {
  const actor = await requirePermission("leads:write");
  const db = await getDb();

  const customerName = String(formData.get("customerName") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const address = String(formData.get("address") || "").trim();
  const serviceArea = String(formData.get("serviceArea") || "").trim();
  const serviceType = String(formData.get("serviceType") || "Deep Clean").trim();
  const customLeadSource = String(formData.get("customLeadSource") || "").trim();
  const leadSource =
    customLeadSource ||
    String(formData.get("leadSource") || "Sales Team").trim() ||
    "Sales Team";
  const quotedAmount = Number(formData.get("quotedAmount") || 0);
  const preferredDate = String(formData.get("preferredDate") || "").trim() || null;
  const nextFollowUpAt = String(formData.get("nextFollowUpAt") || "").trim() || null;
  const leadOwnerId = String(formData.get("leadOwnerId") || actor.id).trim() || actor.id;
  const assistedById = String(formData.get("assistedById") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!customerName || !phone || !address || !serviceArea) {
    throw new Error("Customer name, phone, address, and service area are required.");
  }

  const now = new Date().toISOString();
  const leadId = await nextRecordId(db, "LEAD");

  await db.insert(leads).values({
    id: leadId,
    customerName,
    phone,
    email,
    address,
    serviceArea,
    serviceType,
    leadSource,
    quotedAmount: Number.isFinite(quotedAmount) ? quotedAmount : 0,
    preferredDate,
    status: "NEW",
    nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null,
    leadOwnerId,
    convertedById: null,
    assistedById,
    depositRequired: 100,
    depositStatus: "UNPAID",
    depositAmount: 0,
    notes,
    createdAt: now,
    updatedAt: now,
  });

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: "NOTE",
    summary: `Lead ${leadId} created for ${customerName} (${serviceType}, ${serviceArea}) via ${leadSource}.`,
    shiftLabel: "Intake",
    nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null,
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "LEAD_CREATED",
    entityType: "LEAD",
    entityId: leadId,
    details: { customerName, serviceType, leadSource, quotedAmount, leadOwnerId },
  });

  // Notify assigned Lead Owner / Assisting Rep (in-app + no-reply email with direct link)
  if (leadOwnerId && leadOwnerId !== actor.id) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: leadOwnerId,
      eventType: "LEAD_ASSIGNED",
      title: `New Lead Assigned: ${leadId} (${customerName})`,
      message: `${actor.name} assigned ${leadId} — ${serviceType} in ${serviceArea} (${leadSource}) to you.`,
      entityType: "LEAD",
      entityId: leadId,
    });
  }
  if (leadOwnerId) {
    await sendStaffTaskAssignedEmail(db, {
      recipientUserId: leadOwnerId,
      taskType: "New Lead Assigned",
      taskTitle: `${customerName} — ${serviceType}`,
      taskRef: leadId,
      summary: `${serviceType} at ${address} (${serviceArea}) via ${leadSource}.${Number.isFinite(quotedAmount) && quotedAmount > 0 ? ` Quoted: A$${quotedAmount.toFixed(2)}.` : ""}`,
      scheduleOrDue: preferredDate,
      assignedBy: actor.name,
      directPath: `/leads/${leadId}`,
      ctaLabel: "Open Lead in CRM",
      entityType: "LEAD",
      entityId: leadId,
    });
  }
  if (assistedById && assistedById !== actor.id && assistedById !== leadOwnerId) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: assistedById,
      eventType: "LEAD_ASSIGNED",
      title: `Added as Assisting Rep: ${leadId} (${customerName})`,
      message: `${actor.name} added you to assist on ${leadId} (${serviceType}).`,
      entityType: "LEAD",
      entityId: leadId,
    });
    await sendStaffTaskAssignedEmail(db, {
      recipientUserId: assistedById,
      taskType: "Assisting Lead Assigned",
      taskTitle: `${customerName} — ${serviceType}`,
      taskRef: leadId,
      summary: `You were added as Assisting Rep on ${leadId} (${serviceType}, ${serviceArea}).`,
      scheduleOrDue: preferredDate,
      assignedBy: actor.name,
      directPath: `/leads/${leadId}`,
      ctaLabel: "Open Lead in CRM",
      entityType: "LEAD",
      entityId: leadId,
    });
  }

  // For End of Lease, House, Airbnb, Carpet & Oven/BBQ leads with a valid email & quoted amount,
  // auto-send the official Quote PDF + single combined Quote SMS immediately.
  // Otherwise, send the standard inquiry acknowledgement email + single enquiry SMS.
  let autoQuoteSent = false;
  if (email && email.includes("@")) {
    try {
      const autoRes = await maybeAutoSendLeadQuote(db, {
        leadId,
        actorId: actor.id,
        customerName,
        email,
        phone,
        serviceType,
        serviceAddress: address,
        preferredDate,
        notes,
        quotedAmount: Number.isFinite(quotedAmount) ? quotedAmount : 0,
        sourceLabel: `CRM Lead (${leadSource})`,
      });
      autoQuoteSent = autoRes.sent;
    } catch {
      // Fall back to standard inquiry email if auto-quote fails
    }

    if (!autoQuoteSent) {
      try {
        const thankYou = buildLeadInquiryThankYouEmail({
          customerName,
          leadId,
          serviceType,
          serviceAddress: address,
          serviceArea,
          preferredDate,
        });
        await sendNotification(db, {
          channel: "EMAIL",
          recipientContact: email,
          eventType: "LEAD_INQUIRY_ACKNOWLEDGEMENT",
          title: thankYou.subject,
          message: thankYou.text,
          html: thankYou.html,
          entityType: "LEAD",
          entityId: leadId,
          senderProfile: "INFO",
        });
      } catch {
        // Non-fatal: lead creation still succeeds even if outbound SMTP transiently fails
      }
    }
  }

  // Send ONLY ONE SMS: if the auto-quote SMS was already dispatched, skip the separate Thank-You SMS.
  if (phone && !autoQuoteSent) {
    await sendLeadThankYouSms(db, {
      leadId,
      customerName,
      phone,
      serviceType,
    });
  }

  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
  redirect(`/leads/${leadId}`);
}

export async function updateLeadAction(formData: FormData) {
  const actor = await requirePermission("leads:write");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const status = String(formData.get("status") || "").trim();
  const customLeadSource = String(formData.get("customLeadSource") || "").trim();
  const leadSourceInput =
    customLeadSource || String(formData.get("leadSource") || "").trim();
  const quotedAmount = Number(formData.get("quotedAmount") || 0);
  const preferredDate = String(formData.get("preferredDate") || "").trim() || null;
  const nextFollowUpAt = String(formData.get("nextFollowUpAt") || "").trim() || null;
  const leadOwnerId = String(formData.get("leadOwnerId") || "").trim();
  const convertedById = String(formData.get("convertedById") || "").trim() || null;
  const assistedById = String(formData.get("assistedById") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  const existing = (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0];
  if (!existing) throw new Error("Lead not found.");

  // Enforce backend business rule: cannot manually set BOOKED without verified deposit or manager exception
  if (
    status === "BOOKED" &&
    existing.depositStatus !== "VERIFIED" &&
    existing.depositStatus !== "EXCEPTION_APPROVED"
  ) {
    throw new Error(
      "Business rule violation: A lead cannot move to BOOKED until an authorized user verifies the $100 deposit or a manager approves an exception."
    );
  }

  const nextStatus =
    existing.status === "BOOKED"
      ? "BOOKED"
      : (ALLOWED_MANUAL_STATUSES as readonly string[]).includes(status)
        ? status
        : existing.status;

  const now = new Date().toISOString();

  await db
    .update(leads)
    .set({
      status: nextStatus,
      leadSource: leadSourceInput || existing.leadSource,
      quotedAmount: Number.isFinite(quotedAmount) ? quotedAmount : existing.quotedAmount,
      preferredDate,
      nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null,
      leadOwnerId: leadOwnerId || existing.leadOwnerId,
      convertedById,
      assistedById,
      notes,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  if (nextStatus !== existing.status) {
    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId,
      authorId: actor.id,
      type: "STATUS_CHANGE",
      summary: `Status changed from ${existing.status} to ${nextStatus}.`,
      shiftLabel: "Pipeline Update",
      nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt).toISOString() : null,
      createdAt: now,
    });
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "LEAD_UPDATED",
    entityType: "LEAD",
    entityId: leadId,
    details: { fromStatus: existing.status, toStatus: nextStatus, leadSource: leadSourceInput || existing.leadSource, quotedAmount, leadOwnerId, convertedById, assistedById },
  });

  // Notify when a lead is transferred to a new owner or a rep is assigned to assist/convert
  const nextOwnerId = leadOwnerId || existing.leadOwnerId;
  if (nextOwnerId && nextOwnerId !== existing.leadOwnerId && nextOwnerId !== actor.id) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: nextOwnerId,
      eventType: "LEAD_TRANSFERRED",
      title: `Lead Transferred to You: ${leadId} (${existing.customerName})`,
      message: `${actor.name} transferred ownership of ${leadId} (${existing.serviceType}, ${existing.serviceArea}) to you.`,
      entityType: "LEAD",
      entityId: leadId,
    });
  }
  if (
    assistedById &&
    assistedById !== existing.assistedById &&
    assistedById !== actor.id &&
    assistedById !== nextOwnerId
  ) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: assistedById,
      eventType: "LEAD_ASSIGNED",
      title: `Assigned to Assist on Lead: ${leadId} (${existing.customerName})`,
      message: `${actor.name} assigned you to assist on ${leadId} (${existing.serviceType}).`,
      entityType: "LEAD",
      entityId: leadId,
    });
  }
  if (
    convertedById &&
    convertedById !== existing.convertedById &&
    convertedById !== actor.id &&
    convertedById !== nextOwnerId &&
    convertedById !== assistedById
  ) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: convertedById,
      eventType: "LEAD_ASSIGNED",
      title: `Lead Conversion Attributed: ${leadId} (${existing.customerName})`,
      message: `${actor.name} set you as Converted By on ${leadId}.`,
      entityType: "LEAD",
      entityId: leadId,
    });
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/notifications");
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/finance");
}

export async function addLeadActivityAction(formData: FormData) {
  const actor = await requirePermission("leads:write");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const type = String(formData.get("type") || "NOTE").trim();
  const summary = String(formData.get("summary") || "").trim();
  const requestedShiftLabel = String(formData.get("shiftLabel") || "").trim();
  const nextFollowUpAtRaw = String(formData.get("nextFollowUpAt") || "").trim();

  if (!leadId || !summary) {
    throw new Error("Activity summary is required.");
  }

  const existing = (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0];
  if (!existing) {
    throw new Error("Lead not found.");
  }

  // Sales Reps can only transfer/handoff leads they own or are assigned/assisting on
  if (
    !isManagerOrOwner(actor) &&
    existing.leadOwnerId !== actor.id &&
    existing.assistedById !== actor.id &&
    existing.convertedById !== actor.id
  ) {
    throw new Error(
      "You can only transfer or log handoffs for leads assigned to you."
    );
  }

  // Enforce shift handoff lock:
  // - Only DEVELOPER can choose a custom shift handoff target.
  // - Everyone else (Admin, Manager, Sales) is automatically locked to their login's default.
  const selectedOption = isDeveloperUser(actor)
    ? getAllowedShiftOptions(actor).find(
        (o) => o.value === requestedShiftLabel
      ) || getAllowedShiftOptions(actor)[0]
    : getDefaultShiftOption(actor);

  const shiftLabel = selectedOption.value;
  const now = new Date().toISOString();
  const nextFollowUpIso = nextFollowUpAtRaw
    ? new Date(nextFollowUpAtRaw).toISOString()
    : null;

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type,
    summary,
    shiftLabel,
    nextFollowUpAt: nextFollowUpIso,
    createdAt: now,
  });

  // Update lead's follow-up timestamp and record assistedBy if another rep touched it
  await db
    .update(leads)
    .set({
      nextFollowUpAt: nextFollowUpIso ?? existing.nextFollowUpAt,
      assistedById:
        existing.leadOwnerId !== actor.id && !existing.assistedById
          ? actor.id
          : existing.assistedById,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  // Notify target recipients in-app
  const leadLabel = existing ? `${leadId} (${existing.customerName})` : leadId;
  if (selectedOption.target === "MANAGER_ADMIN") {
    await notifyManagersAndOwners(db, {
      eventType: "SHIFT_HANDOFF",
      title: `Sales Escalation: ${leadLabel}`,
      message: `${actor.name} (${shiftLabel}): ${summary}`,
      entityType: "LEAD",
      entityId: leadId,
    });
  } else {
    const [allUsers, salesGroupRows] = await Promise.all([
      db.select().from(users),
      db
        .select({ userId: userGroups.userId })
        .from(userGroups)
        .where(eq(userGroups.groupId, "SALES_REP")),
    ]);
    const salesUserIds = new Set(salesGroupRows.map((r) => r.userId));
    const targetUsers = allUsers.filter((u) => {
      if (!u.isActive || u.id === actor.id || !salesUserIds.has(u.id)) {
        return false;
      }
      if (selectedOption.target === "ALL_SALES") return true;
      const uShift = resolveUserShift({
        shift: u.shift === "AM" || u.shift === "PM" ? u.shift : "ANY",
        name: u.name,
      });
      if (selectedOption.target === "AM_SALES") return uShift === "AM";
      if (selectedOption.target === "PM_SALES") return uShift === "PM";
      return false;
    });

    for (const recipient of targetUsers) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: recipient.id,
        eventType: "SHIFT_HANDOFF",
        title: `${shiftLabel}: ${leadLabel}`,
        message: `${actor.name}: ${summary}`,
        entityType: "LEAD",
        entityId: leadId,
      });
    }
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
}

export async function submitDepositAction(formData: FormData) {
  const actor = await requirePermission("deposit:submit");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const depositAmount = Number(formData.get("depositAmount") || 100);
  const depositReference = String(formData.get("depositReference") || "").trim();

  if (!leadId || !depositReference || depositAmount < 100) {
    throw new Error(
      "Advance deposit must be at least $100 with a payment reference."
    );
  }

  const existing = (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0];
  if (!existing) throw new Error("Lead not found.");
  if (existing.status === "BOOKED") {
    throw new Error("Lead is already booked.");
  }
  if (!existing.quoteApprovedAt && existing.depositStatus === "UNPAID") {
    throw new Error(
      "Advance deposit gate is locked until the customer approves the Total Quote Invoice link."
    );
  }

  const now = new Date().toISOString();

  await db
    .update(leads)
    .set({
      depositStatus: "SUBMITTED",
      depositAmount,
      depositReference,
      status: "DEPOSIT_PENDING",
      convertedById: existing.convertedById || actor.id,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: "DEPOSIT",
    summary: `Submitted $${depositAmount.toFixed(2)} advance deposit (Ref: ${depositReference}). Awaiting manager verification.`,
    shiftLabel: "Deposit Submission",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "DEPOSIT_SUBMITTED",
    entityType: "LEAD",
    entityId: leadId,
    details: { depositAmount, depositReference },
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/dashboard");
}

export async function verifyDepositAndBookAction(formData: FormData) {
  const actor = await requirePermission("deposit:verify");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const method = String(formData.get("method") || "ONLINE").trim();
  const scheduledDate = String(formData.get("scheduledDate") || "").trim();
  const scheduledTime = String(formData.get("scheduledTime") || "09:00").trim();
  const depositAmount = Number(formData.get("depositAmount") || 100);
  const depositReference = String(formData.get("depositReference") || "").trim();

  const existing = (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0];
  if (!existing) throw new Error("Lead not found.");
  if (existing.status === "BOOKED") throw new Error("Lead is already booked.");

  const finalAmount = depositAmount > 0 ? depositAmount : existing.depositAmount;
  const finalRef = depositReference || existing.depositReference || "";

  if (finalAmount < existing.depositRequired) {
    throw new Error(
      `Deposit must be at least $${existing.depositRequired} to verify and confirm booking.`
    );
  }
  if (!finalRef) {
    throw new Error("A deposit reference is required to verify the payment.");
  }

  const now = new Date().toISOString();
  const converterId = existing.convertedById || existing.leadOwnerId;
  const converter = (
    await db.select().from(users).where(eq(users.id, converterId)).limit(1)
  )[0];
  const commissionAmount = Number(
    (existing.quotedAmount * (converter?.commissionRate ?? 0.1)).toFixed(2)
  );

  // 1. Update Lead -> VERIFIED & BOOKED
  await db
    .update(leads)
    .set({
      depositStatus: "VERIFIED",
      depositAmount: finalAmount,
      depositReference: finalRef,
      depositVerifiedById: actor.id,
      depositVerifiedAt: now,
      status: "BOOKED",
      convertedById: converterId,
      nextFollowUpAt: null,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  // 2. Generate Job (One record, one ID: JOB-001)
  const resolvedScheduledDate =
    parseCalendarDateIso(scheduledDate) ||
    extractPreferredDateIso(existing.preferredDate, existing.notes) ||
    getSydneyTodayIso();
  const jobId = await nextRecordId(db, "JOB");
  await db.insert(jobs).values({
    id: jobId,
    leadId,
    cleanerId: null,
    scheduledDate: resolvedScheduledDate,
    scheduledTime,
    serviceAddress: existing.address,
    serviceType: existing.serviceType,
    totalAmount: existing.quotedAmount,
    status: "BOOKING_CONFIRMED",
    paymentStatus: "DEPOSIT_PAID",
    commissionAmount,
    commissionPaid: false,
    notes: existing.notes,
    createdAt: now,
    updatedAt: now,
  });

  // 3. Record immutable Deposit Payment
  const payId = await nextRecordId(db, "PAYMENT");
  await db.insert(payments).values({
    id: payId,
    jobId,
    leadId,
    kind: "DEPOSIT",
    method: method === "CASH_TO_COMPANY" ? "CASH_TO_COMPANY" : "ONLINE",
    amount: finalAmount,
    status: "VERIFIED",
    reference: finalRef,
    notes: `Verified $${finalAmount.toFixed(2)} advance deposit for ${leadId}`,
    isLocked: true,
    recordedById: actor.id,
    recordedAt: now,
  });

  // 4. Activity & Audit Log
  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: "DEPOSIT",
    summary: `Deposit verified ($${finalAmount.toFixed(2)}, Ref: ${finalRef}). Lead moved to BOOKED and generated ${jobId}.`,
    shiftLabel: "Deposit Verification",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "DEPOSIT_VERIFIED_AND_BOOKED",
    entityType: "LEAD",
    entityId: leadId,
    details: { depositAmount: finalAmount, reference: finalRef, jobId, paymentId: payId },
  });

  // Phase 2 Automation: calculate approved commission splits & send booking/payment confirmation email
  await syncJobCommissions(db, jobId);
  if (existing.email) {
    const emailContent = buildPaymentReceivedEmail({
      customerName: existing.customerName,
      jobId,
      leadId,
      serviceType: existing.serviceType,
      notes: existing.notes,
      amount: finalAmount,
      jobTotal: existing.quotedAmount,
      paymentKind: "DEPOSIT",
      paymentMethod: method === "CASH_TO_COMPANY" ? "CASH_TO_COMPANY" : "ONLINE",
      reference: finalRef,
    });
    const attachments = await buildPaymentInvoiceAttachment({
      invoiceNumber: `INV-${payId}`,
      customerName: existing.customerName,
      customerEmail: existing.email,
      customerPhone: existing.phone,
      serviceType: existing.serviceType,
      serviceAddress: existing.address,
      notes: existing.notes,
      jobId,
      leadId,
      amountPaid: finalAmount,
      jobTotal: existing.quotedAmount,
      paymentKind: "DEPOSIT",
      paymentMethod: method === "CASH_TO_COMPANY" ? "CASH_TO_COMPANY" : "ONLINE",
      reference: finalRef,
      paidAt: now,
    });
    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: existing.email,
      eventType: "PAYMENT_RECEIVED_EMAIL",
      title: emailContent.subject,
      message: emailContent.text,
      html: emailContent.html,
      entityType: "JOB",
      entityId: jobId,
      senderProfile: "SALES",
      attachments,
    });
  } else {
    await sendNotification(db, {
      channel: "SMS",
      recipientContact: existing.phone,
      eventType: "BOOKING_CONFIRMED",
      title: `Booking Confirmed: ${jobId} (${existing.serviceType})`,
      message: `Hi ${existing.customerName}, your A$${finalAmount.toFixed(2)} deposit (${finalRef}) is verified and your ${existing.serviceType} is confirmed for ${scheduledDate || existing.preferredDate || now.slice(0, 10)} at ${scheduledTime}.`,
      entityType: "JOB",
      entityId: jobId,
    });
  }
  await notifyManagersAndOwners(db, {
    eventType: "BOOKING_CONFIRMED",
    title: `New Confirmed Booking: ${jobId}`,
    message: `${existing.customerName} (${leadId}) deposit verified. Ready to assign or offer to a cleaner.`,
    entityType: "JOB",
    entityId: jobId,
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/jobs");
  revalidatePath("/finance");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function approveDepositExceptionAndBookAction(formData: FormData) {
  const actor = await requirePermission("deposit:exception");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const reason = String(formData.get("reason") || "").trim();
  const scheduledDate = String(formData.get("scheduledDate") || "").trim();
  const scheduledTime = String(formData.get("scheduledTime") || "09:00").trim();

  if (!leadId || reason.length < 5) {
    throw new Error("A detailed manager exception reason is required.");
  }

  const existing = (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0];
  if (!existing) throw new Error("Lead not found.");
  if (existing.status === "BOOKED") throw new Error("Lead is already booked.");

  const now = new Date().toISOString();
  const converterId = existing.convertedById || existing.leadOwnerId;
  const converter = (
    await db.select().from(users).where(eq(users.id, converterId)).limit(1)
  )[0];
  const commissionAmount = Number(
    (existing.quotedAmount * (converter?.commissionRate ?? 0.1)).toFixed(2)
  );

  await db
    .update(leads)
    .set({
      depositStatus: "EXCEPTION_APPROVED",
      depositExceptionReason: reason,
      depositVerifiedById: actor.id,
      depositVerifiedAt: now,
      status: "BOOKED",
      convertedById: converterId,
      nextFollowUpAt: null,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  const resolvedScheduledDate =
    parseCalendarDateIso(scheduledDate) ||
    extractPreferredDateIso(existing.preferredDate, existing.notes) ||
    getSydneyTodayIso();
  const jobId = await nextRecordId(db, "JOB");
  await db.insert(jobs).values({
    id: jobId,
    leadId,
    cleanerId: null,
    scheduledDate: resolvedScheduledDate,
    scheduledTime,
    serviceAddress: existing.address,
    serviceType: existing.serviceType,
    totalAmount: existing.quotedAmount,
    status: "BOOKING_CONFIRMED",
    paymentStatus: "UNPAID",
    commissionAmount,
    commissionPaid: false,
    notes: `Deposit Exception Approved: ${reason}. ${existing.notes ?? ""}`,
    createdAt: now,
    updatedAt: now,
  });

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: "DEPOSIT",
    summary: `Manager approved deposit exception ("${reason}"). Lead moved to BOOKED and generated ${jobId}.`,
    shiftLabel: "Manager Exception",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "DEPOSIT_EXCEPTION_APPROVED",
    entityType: "LEAD",
    entityId: leadId,
    details: { reason, jobId },
  });

  await syncJobCommissions(db, jobId);
  await sendNotification(db, {
    channel: existing.email ? "EMAIL" : "SMS",
    recipientContact: existing.email || existing.phone,
    eventType: "BOOKING_CONFIRMED",
    title: `Booking Confirmed: ${jobId} (${existing.serviceType})`,
    message: `Hi ${existing.customerName}, your ${existing.serviceType} is confirmed for ${scheduledDate || existing.preferredDate || now.slice(0, 10)} at ${scheduledTime}.`,
    entityType: "JOB",
    entityId: jobId,
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/jobs");
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

function generateQuoteToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Step 1 before Advance Deposit: Emails the customer the Total Quote Invoice
 * with a 1-click "I'm Okay — Proceed Further" approval link.
 * Clicking that link notifies the team and unlocks the Advance Deposit Gate.
 */
export async function sendLeadQuoteInvoiceAction(formData: FormData) {
  const actor = await requirePermission("quotes:send");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const squareRefId = String(
    formData.get("stripeQuoteId") || formData.get("stripeInvoiceId") || ""
  ).trim();
  const sendEmailFlag = formData.get("sendEmail") !== "false";
  const sendSmsFlag = formData.get("sendSms") !== "false";
  const customTotalRaw = formData.get("quotedAmount");
  const existing = (
    await db.select().from(leads).where(eq(leads.id, leadId)).limit(1)
  )[0];
  if (!existing) throw new Error("Lead not found.");

  if (!sendEmailFlag && !sendSmsFlag) {
    throw new Error("Please select at least one delivery channel (Email or SMS).");
  }

  const email = (existing.email || "").trim();
  const phone = (existing.phone || "").trim();
  if (sendEmailFlag && (!email || !email.includes("@"))) {
    throw new Error(
      "This lead needs a valid customer email address to send the Quote via Email."
    );
  }
  if (sendSmsFlag && !phone) {
    throw new Error(
      "This lead needs a customer phone number to send the Quote via SMS."
    );
  }

  let parsedTotal =
    customTotalRaw !== null && String(customTotalRaw).trim() !== ""
      ? Number(customTotalRaw)
      : existing.quotedAmount;

  let squareInvoiceNum: string | null = null;
  if (squareRefId) {
    try {
      const sqInv = await fetchStripeInvoiceById(squareRefId);
      squareInvoiceNum = sqInv.number || sqInv.id;
      if (sqInv.total > 0 && (!Number.isFinite(parsedTotal) || parsedTotal <= 0)) {
        parsedTotal = sqInv.total;
      }
    } catch {
      // Allow sending the Squeaky Kleaners Quote PDF even if an optional reference wasn't found
    }
  }

  if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
    throw new Error("Please enter a valid positive Total Quoted Amount.");
  }

  const token = existing.quoteApprovalToken || generateQuoteToken();
  const now = new Date().toISOString();
  const baseAppUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com";
  const approvalUrl = `${baseAppUrl}/quote/approve/${token}`;

  await db
    .update(leads)
    .set({
      quotedAmount: parsedTotal,
      quoteApprovalToken: token,
      quoteSentAt: now,
      status:
        existing.status === "NEW" ||
        existing.status === "CONTACTED" ||
        existing.status === "FOLLOW_UP"
          ? "QUOTED"
          : existing.status,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  await syncSquareModeFromDb(db);
  const forceSandbox =
    actor.groups.includes("DEVELOPER") &&
    String(formData.get("forceSandbox") || "").trim().toLowerCase() === "true";

  const sentChannels: string[] = [];

  if (sendEmailFlag && email) {
    const emailContent = buildLeadQuoteInvoiceEmail({
      customerName: existing.customerName,
      leadId: existing.id,
      serviceType: existing.serviceType,
      serviceAddress: existing.address,
      preferredDate: existing.preferredDate,
      notes: existing.notes,
      totalAmount: parsedTotal,
      approvalUrl,
      forceSandbox: forceSandbox || undefined,
    });

    const pdfBytes = await generateLeadQuoteInvoicePdf({
      leadId: existing.id,
      customerName: existing.customerName,
      customerEmail: email,
      customerPhone: existing.phone,
      serviceType: existing.serviceType,
      serviceAddress: existing.address,
      preferredDate: existing.preferredDate,
      notes: existing.notes,
      totalAmount: parsedTotal,
      issuedAt: now,
      approvalUrl,
      forceSandbox: forceSandbox || undefined,
    });
    const pdfBase64 = Buffer.from(pdfBytes).toString("base64");
    const pdfFilename = `Squeaky-Kleaners-Quote-${existing.id}.pdf`;

    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: email,
      eventType: "LEAD_QUOTE_INVOICE_SENT",
      title: emailContent.subject,
      message: emailContent.text,
      html: emailContent.html,
      entityType: "LEAD",
      entityId: leadId,
      senderProfile: "SALES",
      attachments: [
        {
          filename: pdfFilename,
          contentType: "application/pdf",
          base64: pdfBase64,
        },
      ],
    });
    sentChannels.push(`Email (${email})`);
  }

  // Send full Quote SMS (same itemized details, GST total, deposit clause & Proceed Further link)
  if (sendSmsFlag && phone) {
    await sendQuoteSentSms(db, {
      leadId: existing.id,
      customerName: existing.customerName,
      phone,
      email: email || null,
      serviceType: existing.serviceType,
      serviceAddress: existing.address,
      preferredDate: existing.preferredDate,
      notes: existing.notes,
      totalInclGst: parsedTotal,
      approvalUrl,
      forceSandbox: forceSandbox || undefined,
    });
    sentChannels.push(`SMS (${phone})`);
  }

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: sendEmailFlag ? "EMAIL" : "SMS",
    summary: `Sent Total Quote (A$${parsedTotal.toFixed(2)} incl. GST${squareInvoiceNum ? ` • Square Ref ${squareInvoiceNum}` : ""}) via ${sentChannels.join(" & ")} to unlock Advance Deposit Gate.`,
    shiftLabel: "Quote Sent",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "LEAD_QUOTE_SENT",
    entityType: "LEAD",
    entityId: leadId,
    details: {
      email,
      quotedAmount: parsedTotal,
      squareRefId: squareRefId || null,
      approvalUrl,
    },
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/dashboard");
  revalidatePath("/finance");
}

export async function sendLeadQuoteInvoiceSafeAction(
  formData: FormData
): Promise<{ ok: boolean; error?: string }> {
  try {
    await sendLeadQuoteInvoiceAction(formData);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not send Stripe quote invoice.",
    };
  }
}

/**
 * Allows Manager / Owner / Developer to manually unlock the Advance Deposit Gate
 * if the customer confirmed the quote by phone/SMS.
 */
export async function manualUnlockQuoteGateAction(formData: FormData) {
  const actor = await requirePermission("deposit:verify");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const existing = (
    await db.select().from(leads).where(eq(leads.id, leadId)).limit(1)
  )[0];
  if (!existing) throw new Error("Lead not found.");

  const now = new Date().toISOString();
  await db
    .update(leads)
    .set({
      quoteApprovedAt: existing.quoteApprovedAt || now,
      updatedAt: now,
    })
    .where(eq(leads.id, leadId));

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: "STATUS_CHANGE",
    summary: `${actor.name} manually unlocked the Advance Deposit Gate (customer approved quote offline).`,
    shiftLabel: "Gate Unlocked",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "QUOTE_GATE_MANUALLY_UNLOCKED",
    entityType: "LEAD",
    entityId: leadId,
    details: { unlockedBy: actor.name },
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
}

/**
 * Logs an outbound Ringotel Call or SMS against a lead's shared activity timeline.
 * Restricted strictly to roles with `ringotel:access` (Sales, Admin/Owner, Developer).
 */
export async function logRingotelActivityAction(formData: FormData) {
  const channel = String(formData.get("channel") || "CALL").trim().toUpperCase();
  const isSms = channel === "SMS";
  const actor = await requirePermission(isSms ? "ringotel:sms" : "ringotel:call");
  const db = await getDb();

  const leadId = String(formData.get("leadId") || "").trim();
  const message = String(formData.get("message") || "").trim();

  if (!leadId) throw new Error("Lead ID is required.");
  const existing = (
    await db.select().from(leads).where(eq(leads.id, leadId)).limit(1)
  )[0];
  if (!existing) throw new Error("Lead not found.");

  const now = new Date().toISOString();
  const summary = isSms
    ? `Ringotel SMS to ${existing.phone}: ${message || "Sent customer follow-up SMS"}`
    : `Ringotel Call to ${existing.phone}${message ? ` — ${message}` : ""}`;

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId,
    authorId: actor.id,
    type: isSms ? "SMS" : "CALL",
    summary,
    shiftLabel: isSms ? "Ringotel SMS" : "Ringotel Call",
    createdAt: now,
  });

  if (existing.status === "NEW") {
    await db
      .update(leads)
      .set({ status: "CONTACTED", updatedAt: now })
      .where(eq(leads.id, leadId));
  }

  await logAudit(db, {
    actorId: actor.id,
    action: isSms ? "RINGOTEL_SMS_LOGGED" : "RINGOTEL_CALL_LOGGED",
    entityType: "LEAD",
    entityId: leadId,
    details: { phone: existing.phone, channel: isSms ? "SMS" : "CALL" },
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
}

const COMPANY_SMS_SIGNATURE =
  "— Squeaky Kleaners Pty Ltd | 02 9070 3139 | squeakykleaners.com.au";

/**
 * Composes and sends (or queues for SMS API) a custom SMS directly to a lead's phone number.
 * Automatically appends official Squeaky Kleaners company details so staff only type the message.
 */
export async function sendLeadCustomSmsAction(formData: FormData): Promise<{
  ok: boolean;
  fullMessage?: string;
  error?: string;
}> {
  try {
    const actor = await requireUser();
    if (
      !hasPermission(actor, "ringotel:sms") &&
      !hasPermission(actor, "leads:write")
    ) {
      return { ok: false, error: "You do not have permission to send SMS." };
    }

    const db = await getDb();
    const leadId = String(formData.get("leadId") || "").trim();
    const rawMessage = String(formData.get("message") || "").trim();

    if (!leadId) return { ok: false, error: "Lead ID is required." };
    if (!rawMessage) return { ok: false, error: "Please type an SMS message first." };

    const existing = (
      await db.select().from(leads).where(eq(leads.id, leadId)).limit(1)
    )[0];
    if (!existing) return { ok: false, error: "Lead not found." };
    if (!existing.phone?.trim()) {
      return { ok: false, error: "This lead does not have a phone number." };
    }

    const alreadyHasCompany =
      /squeaky\s*kleaners/i.test(rawMessage) && /02\s*9070\s*3139/.test(rawMessage);
    const fullMessage = alreadyHasCompany
      ? rawMessage
      : `${rawMessage}\n\n${COMPANY_SMS_SIGNATURE}`;

    const normalizedPhone =
      existing.phone.replace(/[^\d+]/g, "").trim() || existing.phone.trim();

    await sendNotification(db, {
      channel: "SMS",
      recipientContact: normalizedPhone,
      eventType: "LEAD_MANUAL_SMS",
      title: `SMS to ${existing.customerName} (${existing.id})`,
      message: fullMessage,
      entityType: "LEAD",
      entityId: existing.id,
    });

    const now = new Date().toISOString();
    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId: existing.id,
      authorId: actor.id,
      type: "SMS",
      summary: `SMS to ${existing.phone}: ${fullMessage}`,
      shiftLabel: "CRM SMS",
      createdAt: now,
    });

    if (existing.status === "NEW") {
      await db
        .update(leads)
        .set({ status: "CONTACTED", updatedAt: now })
        .where(eq(leads.id, existing.id));
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "LEAD_SMS_SENT",
      entityType: "LEAD",
      entityId: existing.id,
      details: {
        phone: existing.phone,
        length: fullMessage.length,
      },
    });

    revalidatePath(`/leads/${existing.id}`);
    revalidatePath("/leads");
    revalidatePath("/calls");

    return { ok: true, fullMessage };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not send SMS.",
    };
  }
}

/**
 * Updates the itemized services & add-ons saved on a Lead (and syncs any linked Job),
 * preserving Website Ref / Floor / Parking / Timing / Extra notes and recalculating
 * the Incl. GST quote total automatically.
 */
export async function updateLeadScopeItemsAction(input: {
  leadId: string;
  items: { title: string; qty: number; rateExGst: number }[];
}): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    if (
      !hasPermission(actor, "leads:write") &&
      !hasPermission(actor, "jobs:manage") &&
      !hasPermission(actor, "finance:view")
    ) {
      return {
        ok: false,
        error: "You do not have permission to edit services & add-ons.",
      };
    }
    const db = await getDb();

    const leadId = String(input.leadId || "").trim();
    if (!leadId) return { ok: false, error: "Lead ID is required." };

    const existing = (
      await db.select().from(leads).where(eq(leads.id, leadId)).limit(1)
    )[0];
    if (!existing) return { ok: false, error: "Lead not found." };

    const cleaned = (input.items || [])
      .map((it) => ({
        title: String(it.title || "")
          .replace(/\|/g, " ")
          .replace(/\(\s*\$\d+(?:\.\d{1,2})?(?:\s*\/[^)]+)?\s*\)/g, "")
          .trim(),
        qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        rateExGst: Number((Number(it.rateExGst) || 0).toFixed(2)),
      }))
      .filter((it) => it.title.length > 0);

    if (cleaned.length === 0) {
      return { ok: false, error: "At least one service item is required." };
    }

    const subTotalEx = Number(
      cleaned
        .reduce((sum, it) => sum + it.qty * it.rateExGst, 0)
        .toFixed(2)
    );
    const totalIncl = Number((subTotalEx * 1.1).toFixed(2));

    // Preserve existing structured metadata (Website Ref, Floor, Parking, Timing, Extra)
    const prevScope = parseQuoteScopeDetails(existing.notes);
    const formattedItems = cleaned
      .map((it) => {
        const lineEx = Number((it.qty * it.rateExGst).toFixed(2));
        const priceTag = `($${lineEx % 1 === 0 ? lineEx.toFixed(0) : lineEx.toFixed(2)})`;
        return it.qty > 1
          ? `${it.qty}x ${it.title} ${priceTag}`
          : `${it.title} ${priceTag}`;
      })
      .join(" ; ");

    const rebuiltPieces: string[] = [];
    if (prevScope.websiteRef) rebuiltPieces.push(`Website Ref: ${prevScope.websiteRef}`);
    rebuiltPieces.push(`Items: ${formattedItems}`);
    if (prevScope.floor) rebuiltPieces.push(`Floor: ${prevScope.floor}`);
    if (prevScope.parking) rebuiltPieces.push(`Parking: ${prevScope.parking}`);
    if (prevScope.timing) rebuiltPieces.push(`Timing: ${prevScope.timing}`);
    if (prevScope.extra) {
      rebuiltPieces.push(`Extra: ${prevScope.extra}`);
    } else if (prevScope.plainNote) {
      rebuiltPieces.push(`Extra: ${prevScope.plainNote}`);
    }
    const nextNotes = rebuiltPieces.join(" | ");

    const now = new Date().toISOString();
    await db
      .update(leads)
      .set({
        notes: nextNotes,
        quotedAmount: totalIncl,
        updatedAt: now,
      })
      .where(eq(leads.id, leadId));

    // If this lead already has a linked job, sync notes & job totalAmount too
    const linkedJob = (
      await db.select().from(jobs).where(eq(jobs.leadId, leadId)).limit(1)
    )[0];
    if (linkedJob) {
      await db
        .update(jobs)
        .set({
          notes: nextNotes,
          totalAmount: totalIncl,
          updatedAt: now,
        })
        .where(eq(jobs.id, linkedJob.id));
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "LEAD_ITEMS_UPDATED",
      entityType: "LEAD",
      entityId: leadId,
      details: {
        itemCount: cleaned.length,
        subTotalEx,
        totalIncl,
        syncedJobId: linkedJob?.id || null,
      },
    });

    revalidatePath(`/leads/${leadId}`);
    revalidatePath("/leads");
    if (linkedJob) {
      revalidatePath(`/jobs/${linkedJob.id}`);
      revalidatePath("/jobs");
      revalidatePath("/cleaner");
    }

    return {
      ok: true,
      message: `Saved ${cleaned.length} service/add-on item(s). Updated total: A$${totalIncl.toFixed(2)} incl. GST${linkedJob ? ` (synced to ${linkedJob.id})` : ""}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not save services & pricing.",
    };
  }
}
