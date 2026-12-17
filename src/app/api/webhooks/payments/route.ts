import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { jobs, leads, paymentLinks, payments, users } from "@/db/schema";
import { syncJobCommissions } from "@/lib/commissions";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import { buildPaymentReceivedEmail } from "@/lib/titan-smtp";

// Receives transaction callbacks from approved payment providers (Stripe / Square / Make / Zapier)
export async function POST(request: Request) {
  const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!webhookSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "PAYMENT_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }
  if (webhookSecret) {
    const auth = request.headers.get("authorization");
    const headerSecret = request.headers.get("x-webhook-secret");
    if (auth !== `Bearer ${webhookSecret}` && headerSecret !== webhookSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const payload = (await request.json()) as {
      paymentLinkId?: string;
      transactionId?: string;
      amount?: number;
      provider?: string;
      leadId?: string;
      jobId?: string;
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

    // Attribute webhook-recorded payment to Owner (USR-001) or first active user
    const systemActor = (
      await db.select({ id: users.id }).from(users).limit(1)
    )[0];
    if (!systemActor) {
      return NextResponse.json({ error: "No users configured" }, { status: 500 });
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
      notes: `Auto-recorded via ${payload.provider || link?.provider || "PAYMENT_PROVIDER"} webhook (${link?.id || txId})`,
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
