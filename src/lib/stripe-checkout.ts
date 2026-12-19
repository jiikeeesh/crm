import { and, eq, or } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  integrationSettings,
  jobPhotos,
  jobs,
  leads,
  paymentLinks,
  payments,
  users,
} from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { syncJobCommissions } from "@/lib/commissions";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import {
  buildPaymentReceivedEmail,
  buildPaymentRequestEmail,
} from "@/lib/titan-smtp";

export const PAYMENT_LINK_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const DEPOSIT_BASE_AUD = 100;
export const DEPOSIT_GST_AUD = 10;
export const DEPOSIT_TOTAL_AUD = 110; // $100 AUD + 10% GST

export function getPaymentLinkExpiresAt(createdAt: string): string {
  const ms = new Date(createdAt).getTime();
  const base = Number.isNaN(ms) ? Date.now() : ms;
  return new Date(base + PAYMENT_LINK_TTL_MS).toISOString();
}

export function isPaymentLinkExpired(createdAt: string): boolean {
  const ms = new Date(createdAt).getTime();
  if (Number.isNaN(ms)) return false;
  return Date.now() >= ms + PAYMENT_LINK_TTL_MS;
}

export interface CreatedPaymentLinkResult {
  id: string;
  url: string;
  amount: number;
  purpose: string;
  status: string;
  provider: string;
  createdAt: string;
  expiresAt: string;
  emailedTo: string | null;
}

export async function createStripeCheckoutLink(
  db: Database,
  params: {
    actorId: string;
    leadId?: string | null;
    jobId?: string | null;
    purpose: "DEPOSIT" | "BALANCE";
    amount: number;
    sendChannels?: ("EMAIL" | "WHATSAPP" | "SMS")[];
  }
): Promise<CreatedPaymentLinkResult> {
  const leadId = params.leadId || null;
  const jobId = params.jobId || null;
  const amount = Number(params.amount.toFixed(2));
  const purpose = params.purpose;
  const sendChannels = Array.from(new Set(params.sendChannels || []));

  if ((!leadId && !jobId) || !Number.isFinite(amount) || amount < 0.5) {
    throw new Error(
      "Valid lead/job and a minimum Stripe amount of A$0.50 are required."
    );
  }

  const cfg = (
    await db
      .select()
      .from(integrationSettings)
      .where(eq(integrationSettings.id, "DEFAULT"))
      .limit(1)
  )[0];

  if (!cfg || !cfg.paymentProviderApproved || cfg.paymentProvider === "NONE") {
    throw new Error(
      "Stripe payments are paused. Enable Stripe in Admin → Integrations."
    );
  }

  const lead = leadId
    ? (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0]
    : null;
  const job = jobId
    ? (await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1))[0]
    : null;

  const resolvedLead =
    lead ||
    (job
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, job.leadId))
            .limit(1)
        )[0]
      : null);

  if (
    purpose === "DEPOSIT" &&
    !job &&
    resolvedLead &&
    !resolvedLead.quoteApprovedAt &&
    resolvedLead.depositStatus === "UNPAID" &&
    resolvedLead.status !== "BOOKED"
  ) {
    throw new Error(
      "Advance deposit gate is locked. Please send the Total Quote Invoice to the customer and wait for them to click the approval link first."
    );
  }

  const linkId = await nextRecordId(db, "PAYMENT_LINK");
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const expiresAt = new Date(nowDate.getTime() + PAYMENT_LINK_TTL_MS).toISOString();
  const refTag = jobId || leadId || linkId;

  let generatedUrl = "";
  let providerTxId: string | null = null;

  if (process.env.STRIPE_SECRET_KEY) {
    const baseAppUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com";
    // Stripe requires expires_at >= 30 minutes from now (add 30s buffer for clock skew)
    const stripeExpiresAt = Math.floor(Date.now() / 1000) + 30 * 60 + 30;
    const productName =
      purpose === "DEPOSIT"
        ? `Squeaky Kleaners Advance Deposit ($100 + GST) — ${refTag}`
        : `Squeaky Kleaners Final Balance — ${refTag}`;

    const body = new URLSearchParams({
      mode: "payment",
      expires_at: String(stripeExpiresAt),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "aud",
      "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
      "line_items[0][price_data][product_data][name]": productName,
      "invoice_creation[enabled]": "true",
      "invoice_creation[invoice_data][description]": productName,
      "invoice_creation[invoice_data][metadata][paymentLinkId]": linkId,
      "invoice_creation[invoice_data][metadata][leadId]":
        leadId || resolvedLead?.id || "",
      "invoice_creation[invoice_data][metadata][jobId]": jobId || "",
      "invoice_creation[invoice_data][metadata][purpose]": purpose,
      success_url: `${baseAppUrl}/payment/result?status=success&ref=${encodeURIComponent(linkId)}`,
      cancel_url: `${baseAppUrl}/payment/result?status=cancelled&ref=${encodeURIComponent(linkId)}`,
      client_reference_id: linkId,
      "metadata[paymentLinkId]": linkId,
      "metadata[leadId]": leadId || resolvedLead?.id || "",
      "metadata[jobId]": jobId || "",
      "metadata[purpose]": purpose,
    });
    const cleanEmail = (resolvedLead?.email || "").trim();
    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      body.set("customer_email", cleanEmail);
    }

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": linkId,
      },
      body: body.toString(),
    });

    if (!res.ok) {
      let stripeMsg = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as {
          error?: { type?: string; code?: string; message?: string; param?: string };
        };
        if (errJson?.error) {
          const { type, code, message, param } = errJson.error;
          stripeMsg = [
            message || type || `HTTP ${res.status}`,
            code ? `[${code}]` : "",
            param ? `(param: ${param})` : "",
          ]
            .filter(Boolean)
            .join(" ");
        }
      } catch {
        // ignore
      }
      if (res.status === 401) {
        throw new Error(
          `Stripe authentication failed (401): check STRIPE_SECRET_KEY in Cloudflare Secrets. ${stripeMsg}`
        );
      }
      if (res.status === 429) {
        throw new Error(
          `Stripe rate limit reached (429): please try again shortly. ${stripeMsg}`
        );
      }
      throw new Error(`Stripe Checkout failed (${res.status}): ${stripeMsg}`);
    }

    const data = (await res.json()) as { id: string; url: string };
    generatedUrl = data.url;
    providerTxId = data.id;
  } else if (cfg.paymentLinkBaseUrl) {
    const sep = cfg.paymentLinkBaseUrl.includes("?") ? "&" : "?";
    generatedUrl = `${cfg.paymentLinkBaseUrl}${sep}client_reference_id=${encodeURIComponent(
      linkId
    )}&amount=${amount.toFixed(2)}`;
  } else {
    generatedUrl = `https://buy.stripe.com/pay/${linkId}?amount=${amount.toFixed(2)}&ref=${encodeURIComponent(refTag)}`;
  }

  await db.insert(paymentLinks).values({
    id: linkId,
    leadId: leadId || resolvedLead?.id || null,
    jobId,
    purpose,
    provider: "STRIPE",
    amount,
    url: generatedUrl,
    providerTransactionId: providerTxId,
    status: "PENDING",
    createdById: params.actorId,
    createdAt: now,
  });

  if (
    sendChannels.length === 1 &&
    sendChannels[0] === "EMAIL" &&
    !resolvedLead?.email
  ) {
    throw new Error(
      "Customer email address is required to send via Email. Please add an email to this lead first."
    );
  }

  let emailedTo: string | null = null;
  for (const ch of sendChannels) {
    if (ch === "EMAIL" && resolvedLead?.email) {
      const emailContent = buildPaymentRequestEmail({
        customerName: resolvedLead.customerName,
        refTag,
        linkId,
        purpose,
        amount,
        serviceType: job?.serviceType || resolvedLead.serviceType,
        serviceAddress: job?.serviceAddress || resolvedLead.address,
        quotedTotal: job?.totalAmount || resolvedLead.quotedAmount,
        paymentUrlOrDetails: generatedUrl,
        provider: "STRIPE",
      });
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: resolvedLead.email,
        eventType: "PAYMENT_LINK_SENT",
        title: emailContent.subject,
        message: emailContent.text,
        html: emailContent.html,
        entityType: jobId ? "JOB" : "LEAD",
        entityId: jobId || leadId || linkId,
        senderProfile: "SALES",
      });
      emailedTo = resolvedLead.email;
    } else if ((ch === "WHATSAPP" || ch === "SMS") && resolvedLead?.phone) {
      await sendNotification(db, {
        channel: ch,
        recipientContact: resolvedLead.phone,
        eventType: "PAYMENT_LINK_SENT",
        title: `Squeaky Kleaners Payment Link (${refTag})`,
        message: `Hi ${resolvedLead.customerName}, please complete your ${purpose.toLowerCase()} payment of A$${amount.toFixed(2)} AUD (link expires in 30 minutes): ${generatedUrl}`,
        entityType: jobId ? "JOB" : "LEAD",
        entityId: jobId || leadId || linkId,
      });
    }
  }

  await logAudit(db, {
    actorId: params.actorId,
    action: "PAYMENT_LINK_CREATED",
    entityType: jobId ? "JOB" : "LEAD",
    entityId: jobId || leadId || linkId,
    details: {
      linkId,
      purpose,
      amount,
      provider: "STRIPE",
      expiresAt,
      sendChannels,
    },
  });

  return {
    id: linkId,
    url: generatedUrl,
    amount,
    purpose,
    status: "PENDING",
    provider: "STRIPE",
    createdAt: now,
    expiresAt,
    emailedTo,
  };
}

export interface PaymentLinkStatusResult {
  id: string;
  status: "PENDING" | "PAID" | "EXPIRED";
  amount: number;
  purpose: string;
  url: string;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  transactionId: string | null;
  jobId: string | null;
  leadId: string | null;
  autoBookedJobId?: string | null;
  jobStatus?: string | null;
}

/**
 * Checks Stripe directly for the live payment status of a Payment Link.
 * - Marks link EXPIRED after 30 minutes if unpaid.
 * - When Stripe confirms payment_status === "paid", atomically records the locked
 *   VERIFIED payment, auto-confirms & books the lead/job on DEPOSIT, or marks the
 *   job FULLY_PAID (and auto-completes / optionally auto-closes when Before & After
 *   photos are present) on BALANCE.
 */
export async function syncStripePaymentLinkStatus(
  db: Database,
  linkId: string,
  actorId?: string | null,
  options?: { autoCloseJob?: boolean }
): Promise<PaymentLinkStatusResult | null> {
  const link = (
    await db
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.id, linkId))
      .limit(1)
  )[0];

  if (!link) return null;

  const expiresAt = getPaymentLinkExpiresAt(link.createdAt);

  if (link.status === "PAID") {
    return {
      id: link.id,
      status: "PAID",
      amount: link.amount,
      purpose: link.purpose,
      url: link.url,
      createdAt: link.createdAt,
      expiresAt,
      paidAt: link.paidAt,
      transactionId: link.providerTransactionId,
      jobId: link.jobId,
      leadId: link.leadId,
    };
  }

  if (link.status === "EXPIRED") {
    return {
      id: link.id,
      status: "EXPIRED",
      amount: link.amount,
      purpose: link.purpose,
      url: link.url,
      createdAt: link.createdAt,
      expiresAt,
      paidAt: null,
      transactionId: link.providerTransactionId,
      jobId: link.jobId,
      leadId: link.leadId,
    };
  }

  let stripePaid = false;
  let stripeExpired = isPaymentLinkExpired(link.createdAt);
  let txRef = link.providerTransactionId || `STRIPE-${link.id}`;
  let paidAmount = link.amount;

  if (
    process.env.STRIPE_SECRET_KEY &&
    link.providerTransactionId?.startsWith("cs_")
  ) {
    try {
      const res = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(
          link.providerTransactionId
        )}`,
        {
          headers: {
            Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          },
        }
      );
      if (res.ok) {
        const session = (await res.json()) as {
          id?: string;
          status?: string;
          payment_status?: string;
          payment_intent?: string | null;
          amount_total?: number | null;
        };
        if (
          session.payment_status === "paid" ||
          session.status === "complete"
        ) {
          stripePaid = true;
          stripeExpired = false;
          txRef = session.payment_intent || session.id || txRef;
          if (typeof session.amount_total === "number" && session.amount_total > 0) {
            paidAmount = Number((session.amount_total / 100).toFixed(2));
          }
        } else if (session.status === "expired") {
          stripeExpired = true;
        }
      }
    } catch {
      // Transient network error — keep current PENDING status
    }
  }

  if (stripePaid) {
    const now = new Date().toISOString();
    // Atomic claim: only one poller/webhook can transition PENDING -> PAID
    const claimed = await db
      .update(paymentLinks)
      .set({
        status: "PAID",
        providerTransactionId: txRef,
        paidAt: now,
      })
      .where(
        and(eq(paymentLinks.id, link.id), eq(paymentLinks.status, "PENDING"))
      )
      .returning({ id: paymentLinks.id });

    let autoBookedJobId: string | null = link.jobId || null;
    let updatedJobStatus: string | null = null;

    if (claimed.length > 0) {
      const resolvedActorId =
        actorId ||
        link.createdById ||
        (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

      let targetJobId = link.jobId;
      const targetLeadId = link.leadId;

      // If this was an advance DEPOSIT on a lead, auto-verify deposit & confirm booking/job!
      if (link.purpose === "DEPOSIT" && targetLeadId) {
        const leadRow = (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, targetLeadId))
            .limit(1)
        )[0];

        if (leadRow) {
          await db
            .update(leads)
            .set({
              depositStatus: "VERIFIED",
              depositAmount: paidAmount,
              depositReference: txRef,
              depositVerifiedById: resolvedActorId || null,
              depositVerifiedAt: now,
              status: "BOOKED",
              convertedById: leadRow.convertedById || resolvedActorId || null,
              updatedAt: now,
            })
            .where(eq(leads.id, leadRow.id));

          // Create confirmed Job if one doesn't exist yet for this lead
          const existingJob = (
            await db
              .select({ id: jobs.id })
              .from(jobs)
              .where(eq(jobs.leadId, leadRow.id))
              .limit(1)
          )[0];

          if (existingJob) {
            targetJobId = existingJob.id;
            autoBookedJobId = existingJob.id;
          } else {
            const newJobId = await nextRecordId(db, "JOB");
            const scheduledDate =
              leadRow.preferredDate || new Date().toISOString().slice(0, 10);
            await db.insert(jobs).values({
              id: newJobId,
              leadId: leadRow.id,
              scheduledDate,
              scheduledTime: "09:00 AM",
              serviceAddress: leadRow.address || "Address TBC",
              serviceType: leadRow.serviceType,
              totalAmount:
                leadRow.quotedAmount > 0 ? leadRow.quotedAmount : paidAmount,
              status: "BOOKING_CONFIRMED",
              paymentStatus: "DEPOSIT_PAID",
              notes: `Auto-confirmed after Stripe deposit verification (${txRef})`,
              createdAt: now,
              updatedAt: now,
            });
            targetJobId = newJobId;
            autoBookedJobId = newJobId;
          }
        }
      }

      if (resolvedActorId) {
        const payId = await nextRecordId(db, "PAYMENT");
        await db.insert(payments).values({
          id: payId,
          jobId: targetJobId || null,
          leadId: targetLeadId || null,
          kind: link.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
          method: "ONLINE",
          amount: paidAmount,
          status: "VERIFIED",
          reference: txRef,
          notes: `Auto-verified via Stripe Checkout (${link.id})`,
          isLocked: true,
          recordedById: resolvedActorId,
          recordedAt: now,
        });

        await logAudit(db, {
          actorId: resolvedActorId,
          action: "STRIPE_PAYMENT_AUTO_VERIFIED",
          entityType: "PAYMENT",
          entityId: payId,
          details: {
            paymentLinkId: link.id,
            transactionId: txRef,
            purpose: link.purpose,
            amount: paidAmount,
            jobId: targetJobId,
            leadId: targetLeadId,
          },
        });
      }

      // Recalculate job payment status, auto-complete/close on full Stripe balance, & sync commissions
      if (targetJobId) {
        const jobRow = (
          await db
            .select()
            .from(jobs)
            .where(eq(jobs.id, targetJobId))
            .limit(1)
        )[0];
        if (jobRow) {
          const jobPayments = await db
            .select()
            .from(payments)
            .where(
              or(
                eq(payments.jobId, targetJobId),
                eq(payments.leadId, jobRow.leadId)
              )
            );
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
            : netSettled >= jobRow.totalAmount
              ? "FULLY_PAID"
              : link.purpose === "DEPOSIT"
                ? "DEPOSIT_PAID"
                : "PARTIAL";

          let nextJobStatus = jobRow.status;
          if (
            link.purpose === "BALANCE" &&
            nextPaymentStatus === "FULLY_PAID" &&
            (jobRow.status === "CLEANING_IN_PROGRESS" ||
              jobRow.status === "CLEANER_ARRIVED")
          ) {
            const photos = await db
              .select({ phase: jobPhotos.phase })
              .from(jobPhotos)
              .where(eq(jobPhotos.jobId, targetJobId));
            const hasBefore = photos.some((p) => p.phase === "BEFORE");
            const hasAfter = photos.some((p) => p.phase === "AFTER");
            if (hasBefore && hasAfter) {
              nextJobStatus = options?.autoCloseJob
                ? "JOB_CLOSED"
                : "JOB_COMPLETED";
            }
          }
          updatedJobStatus = nextJobStatus;

          await db
            .update(jobs)
            .set({
              status: nextJobStatus,
              paymentStatus: nextPaymentStatus,
              updatedAt: now,
            })
            .where(eq(jobs.id, targetJobId));

          await syncJobCommissions(db, targetJobId);
        }
      }

      await notifyManagersAndOwners(db, {
        eventType: "PAYMENT_RECEIVED",
        title: `Stripe Payment Verified: A$${paidAmount.toFixed(2)} (${link.purpose})`,
        message: `Stripe transaction ${txRef} automatically verified for ${targetJobId || targetLeadId}.`,
        entityType: targetJobId ? "JOB" : "LEAD",
        entityId: targetJobId || targetLeadId || link.id,
      });

      // Email customer receipt from sales@squeakykleaners.com.au
      const receiptLeadId =
        targetLeadId ||
        (targetJobId
          ? (
              await db
                .select({ leadId: jobs.leadId })
                .from(jobs)
                .where(eq(jobs.id, targetJobId))
                .limit(1)
            )[0]?.leadId
          : null);
      if (receiptLeadId) {
        const receiptLead = (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, receiptLeadId))
            .limit(1)
        )[0];
        if (receiptLead?.email) {
          const emailContent = buildPaymentReceivedEmail({
            customerName: receiptLead.customerName,
            jobId: targetJobId,
            leadId: receiptLeadId,
            amount: paidAmount,
            paymentKind: link.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
            paymentMethod: "ONLINE",
            reference: txRef,
          });
          await sendNotification(db, {
            channel: "EMAIL",
            recipientContact: receiptLead.email,
            eventType: "PAYMENT_RECEIVED_EMAIL",
            title: emailContent.subject,
            message: emailContent.text,
            html: emailContent.html,
            entityType: "PAYMENT",
            entityId: link.id,
            senderProfile: "SALES",
          });
        }
      }
    }

    return {
      id: link.id,
      status: "PAID",
      amount: paidAmount,
      purpose: link.purpose,
      url: link.url,
      createdAt: link.createdAt,
      expiresAt,
      paidAt: now,
      transactionId: txRef,
      jobId: autoBookedJobId,
      leadId: link.leadId,
      autoBookedJobId,
      jobStatus: updatedJobStatus,
    };
  }

  if (stripeExpired) {
    await db
      .update(paymentLinks)
      .set({ status: "EXPIRED" })
      .where(
        and(eq(paymentLinks.id, link.id), eq(paymentLinks.status, "PENDING"))
      );
    return {
      id: link.id,
      status: "EXPIRED",
      amount: link.amount,
      purpose: link.purpose,
      url: link.url,
      createdAt: link.createdAt,
      expiresAt,
      paidAt: null,
      transactionId: link.providerTransactionId,
      jobId: link.jobId,
      leadId: link.leadId,
    };
  }

  return {
    id: link.id,
    status: "PENDING",
    amount: link.amount,
    purpose: link.purpose,
    url: link.url,
    createdAt: link.createdAt,
    expiresAt,
    paidAt: null,
    transactionId: link.providerTransactionId,
    jobId: link.jobId,
    leadId: link.leadId,
  };
}

export interface StripeHealthResult {
  ok: boolean;
  mode: "LIVE" | "TEST" | "UNCONFIGURED";
  hasPublishableKey: boolean;
  message: string;
}

/**
 * Live-verifies the configured Stripe secret key against Stripe's /v1/balance endpoint.
 */
export async function checkStripeHealth(): Promise<StripeHealthResult> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  const hasPublishableKey = Boolean(
    (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "").trim()
  );

  if (!secretKey) {
    return {
      ok: false,
      mode: "UNCONFIGURED",
      hasPublishableKey,
      message: "STRIPE_SECRET_KEY is not configured.",
    };
  }

  const mode: "LIVE" | "TEST" = secretKey.startsWith("sk_live_")
    ? "LIVE"
    : "TEST";

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    const res = await fetch("https://api.stripe.com/v1/balance", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      return {
        ok: true,
        mode,
        hasPublishableKey,
        message: `Connected (${mode === "LIVE" ? "Live" : "Test"} Mode)`,
      };
    }

    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string; type?: string };
    } | null;
    const errMsg =
      body?.error?.message || `Stripe returned HTTP ${res.status}`;
    return {
      ok: false,
      mode,
      hasPublishableKey,
      message: errMsg,
    };
  } catch (err) {
    return {
      ok: false,
      mode,
      hasPublishableKey,
      message:
        err instanceof Error && err.name === "AbortError"
          ? "Stripe API check timed out."
          : "Unable to reach Stripe API.",
    };
  }
}
