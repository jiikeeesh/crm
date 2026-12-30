"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobReviews, jobs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import { buildJobReviewRequestEmail } from "@/lib/titan-smtp";
import {
  buildApprovedGoogleReviewSms,
  GOOGLE_REVIEW_LINK,
} from "@/lib/sms-automation";
import { normalizeDialablePhone } from "@/lib/ringotel";

export async function reviewJobFeedbackAction(input: {
  reviewId: string;
  decision: "APPROVE" | "DECLINE";
}): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    const canApprove =
      hasPermission(actor, "jobs:manage") ||
      hasPermission(actor, "admin:manage") ||
      hasPermission(actor, "dashboard:management");
    if (!canApprove) {
      return {
        ok: false,
        error: "Only Admin, Owner, Manager, or Developer can approve reviews.",
      };
    }

    const db = await getDb();
    const review = (
      await db
        .select()
        .from(jobReviews)
        .where(eq(jobReviews.id, input.reviewId))
        .limit(1)
    )[0];
    if (!review) {
      return { ok: false, error: "Customer review record not found." };
    }

    const now = new Date().toISOString();

    if (input.decision === "DECLINE") {
      await db
        .update(jobReviews)
        .set({
          status: "DECLINED",
          reviewedById: actor.id,
          reviewedAt: now,
        })
        .where(eq(jobReviews.id, review.id));

      await logAudit(db, {
        actorId: actor.id,
        action: "JOB_REVIEW_DECLINED",
        entityType: "JOB",
        entityId: review.jobId,
        details: { reviewId: review.id, rating: review.rating },
      });

      revalidatePath(`/jobs/${review.jobId}`);
      revalidatePath("/analytics");
      return {
        ok: true,
        message:
          "Marked as Internal Only — Google Review link was NOT sent.",
      };
    }

    // APPROVE -> Send Google Review link via Email (+ SMS if phone available)
    const job = (
      await db.select().from(jobs).where(eq(jobs.id, review.jobId)).limit(1)
    )[0];

    const googleUrl =
      (process.env.GOOGLE_REVIEW_URL || "").trim() || GOOGLE_REVIEW_LINK;

    const sentChannels: string[] = [];

    if (review.customerEmail && review.customerEmail.includes("@")) {
      const mail = buildJobReviewRequestEmail({
        customerName: review.customerName,
        jobId: review.jobId,
        serviceType: review.serviceType,
        serviceAddress: job?.serviceAddress || null,
        reviewUrl: googleUrl,
      });
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: review.customerEmail,
        eventType: "GOOGLE_REVIEW_APPROVED_EMAIL",
        title: mail.subject,
        message: mail.text,
        html: mail.html,
        entityType: "JOB",
        entityId: review.jobId,
        senderProfile: "INFO",
      });
      sentChannels.push(`Email (${review.customerEmail})`);
    }

    if (review.customerPhone) {
      const dialable = normalizeDialablePhone(review.customerPhone);
      if (dialable && dialable.replace(/\D/g, "").length >= 8) {
        await sendNotification(db, {
          channel: "SMS",
          recipientContact: dialable,
          eventType: "GOOGLE_REVIEW_APPROVED_SMS",
          title: `Google Review SMS — ${review.customerName} (${review.jobId})`,
          message: buildApprovedGoogleReviewSms({
            customerName: review.customerName,
            serviceType: review.serviceType,
            googleReviewUrl: googleUrl,
          }),
          entityType: "JOB",
          entityId: review.jobId,
        });
        sentChannels.push(`SMS (${dialable})`);
      }
    }

    await db
      .update(jobReviews)
      .set({
        status: "APPROVED",
        reviewedById: actor.id,
        reviewedAt: now,
        googleLinkSentAt: now,
      })
      .where(eq(jobReviews.id, review.id));

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_REVIEW_APPROVED_GOOGLE_SENT",
      entityType: "JOB",
      entityId: review.jobId,
      details: {
        reviewId: review.id,
        rating: review.rating,
        sentChannels,
      },
    });

    revalidatePath(`/jobs/${review.jobId}`);
    revalidatePath("/jobs");
    revalidatePath("/analytics");
    revalidatePath("/notifications");

    return {
      ok: true,
      message:
        sentChannels.length > 0
          ? `Approved! Google Review link sent via ${sentChannels.join(" & ")}.`
          : "Approved! (No customer email or phone found to send Google link.)",
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not process review approval.",
    };
  }
}

export async function deleteJobReviewAction(input: {
  reviewId: string;
}): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const actor = await requireUser();
    const canDelete =
      hasPermission(actor, "records:delete") ||
      hasPermission(actor, "admin:manage") ||
      actor.groups.includes("OWNER") ||
      actor.groups.includes("DEVELOPER");
    if (!canDelete) {
      return {
        ok: false,
        error: "Only Admin / Owner or Developer can delete customer reviews.",
      };
    }

    const db = await getDb();
    const review = (
      await db
        .select()
        .from(jobReviews)
        .where(eq(jobReviews.id, input.reviewId))
        .limit(1)
    )[0];
    if (!review) {
      return { ok: false, error: "Review not found." };
    }

    await db.delete(jobReviews).where(eq(jobReviews.id, review.id));

    await logAudit(db, {
      actorId: actor.id,
      action: "JOB_REVIEW_DELETED",
      entityType: "JOB",
      entityId: review.jobId,
      details: {
        reviewId: review.id,
        customerName: review.customerName,
        rating: review.rating,
        status: review.status,
      },
    });

    revalidatePath(`/jobs/${review.jobId}`);
    revalidatePath("/analytics");

    return {
      ok: true,
      message: `Review ${review.id} (${review.customerName}) deleted.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not delete review.",
    };
  }
}
