import { and, asc, eq, or } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  jobExtraServices,
  jobReviews,
  jobs,
  leads,
  notifications,
  payments,
} from "@/db/schema";
import { sendNotification } from "@/lib/notifications";
import {
  buildFinalJobInvoiceEmail,
  buildInternalReviewRequestEmail,
} from "@/lib/titan-smtp";
import { getAppBaseUrl } from "@/lib/app-url";
import {
  buildFinalJobInvoiceAttachment,
  type FinalInvoiceCustomItem,
} from "@/lib/quote-pdf";
import {
  buildItemizedQuoteRows,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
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

  // 0. Create (or reuse) an internal customer review token for this job
  let internalReviewUrl: string | null = null;
  try {
    const existingReview = (
      await db
        .select({ token: jobReviews.token })
        .from(jobReviews)
        .where(eq(jobReviews.jobId, jobRow.id))
        .limit(1)
    )[0];

    let reviewToken = existingReview?.token || "";
    if (!reviewToken) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      reviewToken = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const revId = await nextRecordId(db, "JOB_REVIEW");
      await db.insert(jobReviews).values({
        id: revId,
        jobId: jobRow.id,
        leadId: jobRow.leadId,
        token: reviewToken,
        customerName,
        customerEmail: email || null,
        customerPhone: leadRow?.phone || null,
        serviceType: serviceName,
        status: "PENDING_CUSTOMER",
        createdAt: new Date().toISOString(),
      });
    }
    const baseAppUrl = await getAppBaseUrl();
    internalReviewUrl = `${baseAppUrl}/review/${reviewToken}`;
  } catch {
    // Non-fatal
  }

  // 1. Job Completed Thank-You + Internal Feedback Link SMS (de-duplicated per jobId)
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
          reviewUrl: internalReviewUrl,
        });
      }
    } catch {
      // Non-fatal
    }
  }

  if (!email || !email.includes("@")) return false;

  let sentAny = false;

  // 2. Internal Review Form Email (NEVER sends Google link until staff approves!)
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

    if (reviewAlready.length === 0 && internalReviewUrl) {
      const reviewEmail = buildInternalReviewRequestEmail({
        customerName,
        jobId: jobRow.id,
        serviceType: serviceName,
        serviceAddress,
        internalReviewUrl,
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

      // Include any priced on-site add-on services in the Final Invoice / Quotation sent after job completion
      const pricedExtras = (
        await db
          .select()
          .from(jobExtraServices)
          .where(eq(jobExtraServices.jobId, jobRow.id))
          .orderBy(asc(jobExtraServices.createdAt))
          .catch(() => [])
      ).filter(
        (ex) =>
          ex.status !== "PENDING_PRICE" &&
          ex.unitPriceExGst !== null &&
          Number(ex.unitPriceExGst) > 0
      );

      let customLineItems: FinalInvoiceCustomItem[] | undefined;
      if (pricedExtras.length > 0) {
        const extrasTotalIncl = pricedExtras.reduce(
          (sum, ex) => sum + Number(ex.totalInclGst || 0),
          0
        );
        const baseTotalIncl = Math.max(
          0,
          Number((jobRow.totalAmount - extrasTotalIncl).toFixed(2))
        );
        const scope = parseQuoteScopeDetails(leadRow?.notes || jobRow.notes || null);
        const baseRows: FinalInvoiceCustomItem[] =
          baseTotalIncl > 0
            ? buildItemizedQuoteRows({
                serviceTitle: serviceName,
                serviceAddress,
                totalInclGst: baseTotalIncl,
                scope,
              }).map((li) => {
                const qtyNum = Math.max(1, Number(li.qty) || 1);
                return {
                  description: li.title,
                  subtitle: li.subtitle,
                  qty: qtyNum,
                  rateExGst: Number((li.unitExGst / qtyNum).toFixed(2)),
                };
              })
            : [];
        const extraRows: FinalInvoiceCustomItem[] = pricedExtras.map((ex) => ({
          description: ex.serviceName,
          subtitle: ex.notes ? `Add-On Service • ${ex.notes}` : "Add-On Service",
          qty: Math.max(1, Number(ex.qty) || 1),
          rateExGst: Number(ex.unitPriceExGst || 0),
        }));
        customLineItems = [...baseRows, ...extraRows];
      }

      const finalEmail = buildFinalJobInvoiceEmail({
        customerName,
        invoiceNumber,
        jobId: jobRow.id,
        serviceType: serviceName,
        serviceAddress,
        notes: leadRow?.notes || null,
        jobTotal: jobRow.totalAmount,
        payments: paymentLines,
        customLineItems,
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
        customLineItems,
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
