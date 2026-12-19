import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { jobs, leads, paymentLinks, payments, users } from "@/db/schema";
import { syncJobCommissions } from "@/lib/commissions";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import { syncStripePaymentLinkStatus } from "@/lib/stripe-checkout";
import { buildPaymentReceivedEmail } from "@/lib/titan-smtp";

async function verifyStripeSignature(
  rawBody: string,
  sigHeader: string,
  secret: string
): Promise<boolean> {
  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const idx = kv.indexOf("=");
      return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ["", ""];
    })
  );
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;

  // Reject replay attacks older than 5 minutes
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`${timestamp}.${rawBody}`)
  );
  const expectedHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (expectedHex.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    diff |= expectedHex.charCodeAt(i) ^ v1.charCodeAt(i);
  }
  return diff === 0;
}

// Receives transaction callbacks from Stripe Checkout (checkout.session.completed) or webhook automation
export async function POST(request: Request) {
  const rawBody = await request.text();
  const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const stripeSig = request.headers.get("stripe-signature");

  if (stripeSig && stripeWebhookSecret) {
    const valid = await verifyStripeSignature(
      rawBody,
      stripeSig,
      stripeWebhookSecret
    );
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid Stripe webhook signature." },
        { status: 400 }
      );
    }
  } else if (webhookSecret) {
    const auth = request.headers.get("authorization");
    const headerSecret = request.headers.get("x-webhook-secret");
    if (auth !== `Bearer ${webhookSecret}` && headerSecret !== webhookSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }

  try {
    const raw = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        object?: {
          id?: string;
          payment_intent?: string;
          amount_total?: number;
          client_reference_id?: string;
          metadata?: {
            paymentLinkId?: string;
            leadId?: string;
            jobId?: string;
          };
        };
      };
      paymentLinkId?: string;
      transactionId?: string;
      amount?: number;
      provider?: string;
      leadId?: string;
      jobId?: string;
    };

    // Acknowledge non-checkout Stripe events cleanly so Stripe doesn't retry them
    if (raw.type && raw.type !== "checkout.session.completed") {
      return NextResponse.json({ received: true, ignored: raw.type });
    }

    const stripeObj =
      raw.type === "checkout.session.completed" ? raw.data?.object : undefined;
    const payload = {
      paymentLinkId:
        raw.paymentLinkId ||
        stripeObj?.metadata?.paymentLinkId ||
        stripeObj?.client_reference_id,
      transactionId:
        raw.transactionId || stripeObj?.payment_intent || stripeObj?.id,
      amount:
        raw.amount ??
        (typeof stripeObj?.amount_total === "number"
          ? stripeObj.amount_total / 100
          : undefined),
      provider: raw.provider || "STRIPE",
      leadId: raw.leadId || stripeObj?.metadata?.leadId,
      jobId: raw.jobId || stripeObj?.metadata?.jobId,
    };

    const db = await getDb();
    const now = new Date().toISOString();

    const link = payload.paymentLinkId
      ? (
          await db
            .select()
            .from(paymentLinks)
            .where(eq(paymentLinks.id, payload.paymentLinkId))
            .limit(1)
        )[0]
      : null;

    // Attribute webhook-recorded payment to Owner (USR-001) or first active user
    const systemActor = (
      await db.select({ id: users.id }).from(users).limit(1)
    )[0];
    if (!systemActor) {
      return NextResponse.json({ error: "No users configured" }, { status: 500 });
    }

    // Atomic Stripe link sync: prevents duplicate payments when both webhook & 5s poller run,
    // and auto-confirms lead booking + job creation on DEPOSIT.
    if (link && (payload.provider || link.provider) === "STRIPE") {
      const synced = await syncStripePaymentLinkStatus(
        db,
        link.id,
        systemActor.id
      );
      return NextResponse.json({
        ok: true,
        paymentLinkId: link.id,
        status: synced?.status || link.status,
      });
    }

    const jobId = payload.jobId || link?.jobId || null;
    const leadId = payload.leadId || link?.leadId || null;
    const amount = Number(payload.amount || link?.amount || 0);
    const txId =
      payload.transactionId || link?.providerTransactionId || `TX-${Date.now()}`;

    if (amount <= 0 || (!jobId && !leadId)) {
      return NextResponse.json(
        { error: "Missing valid amount and leadId/jobId or paymentLinkId" },
        { status: 400 }
      );
    }

    const payId = await nextRecordId(db, "PAYMENT");
    await db.insert(payments).values({
      id: payId,
      jobId,
      leadId,
      kind: link?.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
      method: "ONLINE",
      amount,
      status: "VERIFIED",
      reference: txId,
      notes: `Auto-recorded via ${payload.provider || link?.provider || "STRIPE"} webhook (${link?.id || txId})`,
      isLocked: true,
      recordedById: systemActor.id,
      recordedAt: now,
    });

    if (link) {
      await db
        .update(paymentLinks)
        .set({
          status: "PAID",
          providerTransactionId: txId,
          paidAt: now,
        })
        .where(eq(paymentLinks.id, link.id));
    }

    if (jobId) {
      const job = (
        await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
      )[0];
      if (job) {
        const jobPayments = await db
          .select()
          .from(payments)
          .where(eq(payments.jobId, jobId));
        const hasCashHeld = jobPayments.some(
          (p) =>
            p.status === "CASH_HELD_BY_CLEANER" ||
            p.status === "REMITTANCE_PENDING"
        );
        const netSettled = jobPayments
          .filter((p) => p.status === "VERIFIED" || p.status === "REMITTED")
          .reduce((sum, p) => sum + p.amount, 0);

        const nextPaymentStatus = hasCashHeld
          ? "CASH_HELD_BY_CLEANER"
          : netSettled >= job.totalAmount
            ? "FULLY_PAID"
            : "PARTIAL";

        await db
          .update(jobs)
          .set({ paymentStatus: nextPaymentStatus, updatedAt: now })
          .where(eq(jobs.id, jobId));

        await syncJobCommissions(db, jobId);
      }
    }

    await logAudit(db, {
      actorId: systemActor.id,
      action: "PAYMENT_WEBHOOK_RECORDED",
      entityType: "PAYMENT",
      entityId: payId,
      details: { paymentLinkId: link?.id, transactionId: txId, amount, jobId, leadId },
    });

    await notifyManagersAndOwners(db, {
      eventType: "PAYMENT_RECEIVED",
      title: `Online Payment Received: A$${amount.toFixed(2)} (${payId})`,
      message: `Transaction ${txId} recorded for ${jobId || leadId}.`,
      entityType: jobId ? "JOB" : "LEAD",
      entityId: jobId || leadId || payId,
    });

    // Email the customer via Titan SMTP confirming online payment received
    const targetLeadId =
      leadId ||
      (jobId
        ? (
            await db
              .select({ leadId: jobs.leadId })
              .from(jobs)
              .where(eq(jobs.id, jobId))
              .limit(1)
          )[0]?.leadId
        : null);
    if (targetLeadId) {
      const lead = (
        await db.select().from(leads).where(eq(leads.id, targetLeadId)).limit(1)
      )[0];
      if (lead?.email) {
        const emailContent = buildPaymentReceivedEmail({
          customerName: lead.customerName,
          jobId,
          leadId: targetLeadId,
          amount,
          paymentKind: link?.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
          paymentMethod: "ONLINE",
          reference: txId,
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
    }

    return NextResponse.json({ ok: true, paymentId: payId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook processing failed" },
      { status: 500 }
    );
  }
}
