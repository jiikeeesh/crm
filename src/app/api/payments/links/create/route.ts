import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cleaners, jobPhotos, jobs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  createStripeCheckoutLink,
  DEPOSIT_TOTAL_AUD,
} from "@/lib/stripe-checkout";

/**
 * Creates a 30-minute expiring Stripe Checkout link (+ optional Email/WhatsApp/SMS send).
 * Accessible by:
 * - CRM staff with `deposit:submit` or `finance:record` (for Leads or Jobs)
 * - The assigned Cleaner (`cleaner:portal`) for their own active Job's final balance
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      leadId?: string | null;
      jobId?: string | null;
      purpose?: "DEPOSIT" | "BALANCE";
      amount?: number;
      sendChannels?: string[];
    };

    const leadId = body.leadId ? String(body.leadId).trim() : null;
    const jobId = body.jobId ? String(body.jobId).trim() : null;
    const purpose: "DEPOSIT" | "BALANCE" =
      body.purpose === "BALANCE" ? "BALANCE" : "DEPOSIT";
    const amount =
      typeof body.amount === "number" && Number.isFinite(body.amount)
        ? body.amount
        : purpose === "DEPOSIT"
          ? DEPOSIT_TOTAL_AUD
          : 0;
    const sendChannels = Array.isArray(body.sendChannels)
      ? (body.sendChannels
          .map((c) => String(c).trim().toUpperCase())
          .filter(
            (c) => c === "EMAIL" || c === "WHATSAPP" || c === "SMS"
          ) as ("EMAIL" | "WHATSAPP" | "SMS")[])
      : [];

    const db = await getDb();
    const isStaffAllowed =
      hasPermission(user, "deposit:submit") ||
      hasPermission(user, "finance:record");

    if (!isStaffAllowed) {
      // Check if this is the assigned Cleaner requesting a BALANCE link for their own job
      if (!hasPermission(user, "cleaner:portal") || !jobId || purpose !== "BALANCE") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const cleaner = (
        await db
          .select({ id: cleaners.id })
          .from(cleaners)
          .where(eq(cleaners.userId, user.id))
          .limit(1)
      )[0];
      const job = (
        await db
          .select({ id: jobs.id, cleanerId: jobs.cleanerId })
          .from(jobs)
          .where(eq(jobs.id, jobId))
          .limit(1)
      )[0];
      if (!cleaner || !job || job.cleanerId !== cleaner.id) {
        return NextResponse.json(
          { error: "Forbidden: job is not assigned to your cleaner account." },
          { status: 403 }
        );
      }

      // Enforce Before & After cleaning photos before allowing a cleaner to generate a QR / payment link
      const uploadedPhotos = await db
        .select({ phase: jobPhotos.phase })
        .from(jobPhotos)
        .where(eq(jobPhotos.jobId, job.id));
      const hasBefore = uploadedPhotos.some((p) => p.phase === "BEFORE");
      const hasAfter = uploadedPhotos.some((p) => p.phase === "AFTER");
      if (!hasBefore || !hasAfter) {
        return NextResponse.json(
          {
            error:
              "Please take and upload your After Cleaning photo first before generating the QR payment link.",
          },
          { status: 400 }
        );
      }
    }

    const result = await createStripeCheckoutLink(db, {
      actorId: user.id,
      leadId,
      jobId,
      purpose,
      amount,
      sendChannels,
    });

    return NextResponse.json({ ok: true, link: result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not create Stripe payment link.",
      },
      { status: 400 }
    );
  }
}
