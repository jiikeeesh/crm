import { NextResponse } from "next/server";
import { eq, like } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { jobs, leads, paymentLinks, payments, users } from "@/db/schema";
import { syncJobCommissions } from "@/lib/commissions";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import { syncStripePaymentLinkStatus } from "@/lib/stripe-checkout";
import { buildPaymentReceivedEmail } from "@/lib/titan-smtp";
import { buildPaymentInvoiceAttachment } from "@/lib/quote-pdf";

async function verifySquareSignature(
  notificationUrl: string,
  rawBody: string,
  sigHeader: string,
  signatureKey: string
): Promise<boolean> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(signatureKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`${notificationUrl}${rawBody}`)
  );
  const expectedBase64 = Buffer.from(sigBuf).toString("base64");
  if (expectedBase64.length !== sigHeader.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedBase64.length; i++) {
    diff |= expectedBase64.charCodeAt(i) ^ sigHeader.charCodeAt(i);
  }
  return diff === 0;
}

// Receives transaction callbacks from Square Webhooks (payment.updated / order.updated) or automation
export async function POST(request: Request) {
  const rawBody = await request.text();
  const squareWebhookKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  const squareSig = request.headers.get("x-square-hmacsha256-signature");

  if (squareSig && squareWebhookKey) {
    const notificationUrl =
      process.env.SQUARE_WEBHOOK_NOTIFICATION_URL || request.url;
    const valid = await verifySquareSignature(
      notificationUrl,
      rawBody,
      squareSig,
      squareWebhookKey
    );
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid Square webhook signature." },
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
      { error: "SQUARE_WEBHOOK_SIGNATURE_KEY is not configured." },
      { status: 503 }
    );
  }

  try {
    const raw = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        object?: {
          payment?: {
            id?: string;
            order_id?: string;
            status?: string;
            amount_money?: { amount?: number };
          };
          order_updated?: {
            order_id?: string;
            state?: string;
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

    const db = await getDb();
    const systemActor = (
      await db.select({ id: users.id }).from(users).limit(1)
    )[0];
    if (!systemActor) {
      return NextResponse.json({ error: "No users configured" }, { status: 500 });
    }

    // Handle Square payment.updated / order.updated events by matching order_id to payment_links
    const squareOrderId =
      raw.data?.object?.payment?.order_id ||
      raw.data?.object?.order_updated?.order_id;
    if (raw.type && (raw.type.startsWith("payment.") || raw.type.startsWith("order."))) {
      if (!squareOrderId) {
        return NextResponse.json({ received: true, ignored: raw.type });
      }
      const matchedLink = (
        await db
          .select()
          .from(paymentLinks)
          .where(like(paymentLinks.providerTransactionId, `sqord:${squareOrderId}:%`))
          .limit(1)
      )[0];
      if (!matchedLink) {
        return NextResponse.json({ received: true, matched: false });
      }
      const synced = await syncStripePaymentLinkStatus(
        db,
        matchedLink.id,
        systemActor.id
      );
      return NextResponse.json({
        ok: true,
        paymentLinkId: matchedLink.id,
        status: synced?.status || matchedLink.status,
      });
    }

    const link = raw.paymentLinkId
      ? (
          await db
            .select()
            .from(paymentLinks)
            .where(eq(paymentLinks.id, raw.paymentLinkId))
            .limit(1)
        )[0]
      : null;

    if (link && (raw.provider || link.provider) === "SQUARE") {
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

    const now = new Date().toISOString();
    const jobId = raw.jobId || link?.jobId || null;
    const leadId = raw.leadId || link?.leadId || null;
    const amount = Number(raw.amount || link?.amount || 0);
    const txId =
      raw.transactionId || link?.providerTransactionId || `SQ-${Date.now()}`;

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
      notes: `Auto-recorded via ${raw.provider || link?.provider || "SQUARE"} webhook (${link?.id || txId})`,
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
      title: `Square Payment Received: A$${amount.toFixed(2)} (${payId})`,
      message: `Transaction ${txId} recorded for ${jobId || leadId}.`,
      entityType: jobId ? "JOB" : "LEAD",
      entityId: jobId || leadId || payId,
    });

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
        const attachments = await buildPaymentInvoiceAttachment({
          invoiceNumber: `INV-${payId}`,
          customerName: lead.customerName,
          customerEmail: lead.email,
          customerPhone: lead.phone,
          serviceType: lead.serviceType,
          serviceAddress: lead.address,
          jobId,
          leadId: targetLeadId,
          amountPaid: amount,
          jobTotal: lead.quotedAmount,
          paymentKind: link?.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
          paymentMethod: "ONLINE",
          reference: txId,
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

    return NextResponse.json({ ok: true, paymentId: payId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook processing failed" },
      { status: 500 }
    );
  }
}
