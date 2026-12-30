import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobReviews } from "@/db/schema";
import { notifyManagersAndOwners } from "@/lib/notifications";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return NextResponse.json({ error: "Invalid review link." }, { status: 400 });
    }

    const body = (await request.json()) as {
      rating?: number;
      comment?: string;
    };
    const rating = Math.round(Number(body.rating || 0));
    const comment = String(body.comment || "").trim().slice(0, 2000);

    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Please select a star rating from 1 to 5." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const review = (
      await db
        .select()
        .from(jobReviews)
        .where(eq(jobReviews.token, cleanToken))
        .limit(1)
    )[0];

    if (!review) {
      return NextResponse.json({ error: "Review link not found." }, { status: 404 });
    }

    if (review.status !== "PENDING_CUSTOMER") {
      return NextResponse.json({
        ok: true,
        alreadySubmitted: true,
        message: "Thank you! Your feedback has already been received.",
      });
    }

    const now = new Date().toISOString();
    await db
      .update(jobReviews)
      .set({
        rating,
        comment: comment || null,
        status: "SUBMITTED",
        submittedAt: now,
      })
      .where(eq(jobReviews.id, review.id));

    // Notify Admin / Owner / Manager so they can approve & send the Google Review link
    await notifyManagersAndOwners(db, {
      eventType: "CUSTOMER_REVIEW_SUBMITTED",
      title: `Customer Review (${rating}★) on ${review.jobId} — Approval Needed`,
      message: `${review.customerName} left a ${rating}/5 star internal review for ${review.serviceType}${comment ? `: "${comment.slice(0, 140)}"` : ""}. Open ${review.jobId} to approve & send the Google Review link.`,
      entityType: "JOB",
      entityId: review.jobId,
    });

    return NextResponse.json({
      ok: true,
      message:
        "Thank you for your feedback! Our Squeaky Kleaners Sydney team truly appreciates it.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not submit your review.",
      },
      { status: 500 }
    );
  }
}
