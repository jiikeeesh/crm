import { and, asc, eq, or } from "drizzle-orm";
import type { Database } from "@/db";
import { jobs, leads, notifications, payments } from "@/db/schema";
import { sendNotification } from "@/lib/notifications";
import {
  buildFinalJobInvoiceEmail,
  buildJobReviewRequestEmail,
} from "@/lib/titan-smtp";
import { buildFinalJobInvoiceAttachment } from "@/lib/quote-pdf";
import { sendJobCompletedThankYouSms } from "@/lib/sms-automation";

/**
 * Automatically runs when a job reaches `JOB_COMPLETED` or `JOB_CLOSED`:
 * 1. Sends the Thank-You & Google Review Request email (de-duplicated per jobId)
 * 2. Sends the Final Full Tax Invoice Summary email + attached PDF showing
 *    Advance Deposit + Final Balance breakdown & overall total (de-duplicated per jobId)
 * 3. Queues/sends the Job Completed Thank-You SMS (de-duplicated per jobId)
 */
export async function maybeSendJobReviewEmail(
  db: Database,
  jobId: string
): Promise<boolean> {
  if (!jobId) return false;

  const jobRow = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!jobRow) return false;

  const leadRow = (
    await db
      .select()
      .from(leads)
      .where(eq(leads.id, jobRow.leadId))
      .limit(1)
  )[0];

  const email = (leadRow?.email || "").trim();
  const serviceName =
    jobRow.serviceType || leadRow?.serviceType || "Cleaning Service";
  const customerName = leadRow?.customerName || "Valued Customer";
  const serviceAddress =
    jobRow.serviceAddress || leadRow?.address || "Greater Sydney, NSW";

  // 1. Job Completed Thank-You SMS (de-duplicated per jobId)
  if (leadRow?.phone) {
    try {
      const smsAlready = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.eventType, "JOB_COMPLETED_THANK_YOU_SMS"),
            eq(notifications.entityType, "JOB"),
            eq(notifications.entityId, jobId)
          )
        )
        .limit(1);
      if (smsAlready.length === 0) {
        await sendJobCompletedThankYouSms(db, {
          jobId: jobRow.id,
          customerName,
          phone: leadRow.phone,
          serviceType: serviceName,
        });
      }
    } catch {
      // Non-fatal
    }
  }

  if (!email || !email.includes("@")) return false;

  let sentAny = false;

  // 2. Thank-You & Google Review Request Email (de-duplicated per jobId)
  try {
    const reviewAlready = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.eventType, "JOB_REVIEW_REQUEST_EMAIL"),
          eq(notifications.entityType, "JOB"),
          eq(notifications.entityId, jobId)
        )
      )
      .limit(1);

    if (reviewAlready.length === 0) {
      const reviewEmail = buildJobReviewRequestEmail({
        customerName,
        jobId: jobRow.id,
        serviceType: serviceName,
        serviceAddress,
      });

      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: email,
        eventType: "JOB_REVIEW_REQUEST_EMAIL",
        title: reviewEmail.subject,
        message: reviewEmail.text,
        html: reviewEmail.html,
        entityType: "JOB",
        entityId: jobRow.id,
        senderProfile: "INFO",
      });
      sentAny = true;
    }
  } catch {
    // Non-fatal
  }

  // 3. Final Full Tax Invoice Summary Email + PDF (Advance + Balance + Overall Breakdown)
  try {
    const invoiceAlready = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.eventType, "JOB_FINAL_INVOICE_EMAIL"),
          eq(notifications.entityType, "JOB"),
          eq(notifications.entityId, jobId)
        )
      )
      .limit(1);

    if (invoiceAlready.length === 0) {
      const jobPayments = await db
        .select()
        .from(payments)
        .where(
          or(eq(payments.jobId, jobRow.id), eq(payments.leadId, jobRow.leadId))
        )
        .orderBy(asc(payments.recordedAt));

      const paymentLines = jobPayments
        .filter((p) => Number(p.amount) !== 0)
        .map((p) => ({
          kind: p.kind,
          method: p.method,
          amount: Number(p.amount),
          paidAt: p.recordedAt,
          reference: p.reference,
        }));

      const nowIso = new Date().toISOString();
      const invoiceNumber = `FINAL-${jobRow.id}`;

      const finalEmail = buildFinalJobInvoiceEmail({
        customerName,
        invoiceNumber,
        jobId: jobRow.id,
        serviceType: serviceName,
        serviceAddress,
        notes: leadRow?.notes || null,
        jobTotal: jobRow.totalAmount,
        payments: paymentLines,
      });

      const attachments = await buildFinalJobInvoiceAttachment({
        invoiceNumber,
        jobId: jobRow.id,
        leadId: jobRow.leadId,
        customerName,
        customerEmail: email,
        customerPhone: leadRow?.phone || null,
        serviceType: serviceName,
        serviceAddress,
        scheduledDate: jobRow.scheduledDate,
        notes: leadRow?.notes || null,
        jobTotal: jobRow.totalAmount,
        payments: paymentLines,
        issuedAt: nowIso,
      });

      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: email,
        eventType: "JOB_FINAL_INVOICE_EMAIL",
        title: finalEmail.subject,
        message: finalEmail.text,
        html: finalEmail.html,
        entityType: "JOB",
        entityId: jobRow.id,
        senderProfile: "SALES",
        attachments,
      });
      sentAny = true;
    }
  } catch {
    // Non-fatal: job completion still succeeds even if SMTP transiently fails
  }

  return sentAny;
}
