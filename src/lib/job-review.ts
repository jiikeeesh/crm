import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { jobs, leads, notifications } from "@/db/schema";
import { sendNotification } from "@/lib/notifications";
import { buildJobReviewRequestEmail } from "@/lib/titan-smtp";
import { sendJobCompletedThankYouSms } from "@/lib/sms-automation";

/**
 * Automatically emails the customer requesting a Google review as soon as their
 * job reaches `JOB_COMPLETED` or `JOB_CLOSED`.
 * De-duplicated per `jobId` via `notifications.eventType = "JOB_REVIEW_REQUEST_EMAIL"`
 * so the customer receives at most one review request per completed job.
 */
export async function maybeSendJobReviewEmail(
  db: Database,
  jobId: string
): Promise<boolean> {
  if (!jobId) return false;

  // Guard: never send a second review email for the same job
  const alreadySent = await db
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

  if (alreadySent.length > 0) return false;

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

  // Also queue/send the Job Completed Thank-You SMS (de-duplicated per jobId)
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

  try {
    const reviewEmail = buildJobReviewRequestEmail({
      customerName,
      jobId: jobRow.id,
      serviceType: serviceName,
      serviceAddress: jobRow.serviceAddress || leadRow?.address || null,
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
    return true;
  } catch {
    // Non-fatal: job completion still succeeds even if outbound SMTP transiently fails
    return false;
  }
}
