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
import { buildPaymentInvoiceAttachment } from "@/lib/quote-pdf";
import { maybeSendJobReviewEmail } from "@/lib/job-review";
import { upsertDepositInvoice, upsertFinalInvoice } from "@/lib/crm-invoices";
import {
  isSquareSandboxMode,
  syncSquareModeFromDb,
  type SquareMode,
} from "@/lib/square-mode";
import { extractPreferredDateIso, getSydneyTodayIso } from "@/lib/format";

export const PAYMENT_LINK_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const DEPOSIT_BASE_AUD = 100;
export const DEPOSIT_GST_AUD = 10;
export const DEPOSIT_TOTAL_AUD = 110; // $100 AUD + 10% GST
export const SQUARE_API_VERSION = "2025-01-23";

export function getSquareConfig(overrideMode?: SquareMode) {
  const isSandbox = overrideMode
    ? overrideMode === "sandbox"
    : isSquareSandboxMode();

  const accessToken = isSandbox
    ? (
        process.env.SQUARE_SANDBOX_ACCESS_TOKEN ||
        process.env.SQUARE_ACCESS_TOKEN ||
        ""
      ).trim()
    : (
        process.env.SQUARE_PROD_ACCESS_TOKEN ||
        process.env.SQUARE_ACCESS_TOKEN ||
        ""
      ).trim();

  const locationId = isSandbox
    ? (
        process.env.SQUARE_SANDBOX_LOCATION_ID ||
        process.env.SQUARE_LOCATION_ID ||
        ""
      ).trim()
    : (
        process.env.SQUARE_PROD_LOCATION_ID ||
        process.env.SQUARE_LOCATION_ID ||
        ""
      ).trim();

  const applicationId = isSandbox
    ? (
        process.env.SQUARE_SANDBOX_APPLICATION_ID ||
        process.env.SQUARE_APPLICATION_ID ||
        ""
      ).trim()
    : (
        process.env.SQUARE_PROD_APPLICATION_ID ||
        process.env.SQUARE_APPLICATION_ID ||
        ""
      ).trim();

  const baseUrl = isSandbox
    ? "https://connect.squareupsandbox.com"
    : "https://connect.squareup.com";
  return {
    accessToken,
    locationId,
    applicationId,
    isSandbox,
    baseUrl,
  };
}

export function squareHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Square-Version": SQUARE_API_VERSION,
    "Content-Type": "application/json",
  };
}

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
    sendChannels?: ("EMAIL" | "SMS")[];
  }
): Promise<CreatedPaymentLinkResult> {
  await syncSquareModeFromDb(db);
  const leadId = params.leadId || null;
  const jobId = params.jobId || null;
  const amount = Number(params.amount.toFixed(2));
  const purpose = params.purpose;
  const sendChannels = Array.from(new Set(params.sendChannels || []));

  if ((!leadId && !jobId) || !Number.isFinite(amount) || amount < 1) {
    throw new Error(
      "Valid lead/job and a minimum Square amount of A$1.00 are required."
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
      "Square payments are paused. Enable Square in Admin → Integrations."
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

  const sq = getSquareConfig();
  if (sq.accessToken && sq.locationId) {
    const baseAppUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com";
    const productName =
      purpose === "DEPOSIT"
        ? `Squeaky Kleaners Booking Deposit ($100 + GST) — ${refTag}`
        : `Squeaky Kleaners Final Balance — ${refTag}`;

    const cleanEmail = (resolvedLead?.email || "").trim();
    const payload: Record<string, unknown> = {
      idempotency_key: linkId,
      description: `${productName} (Ref: ${linkId})`,
      quick_pay: {
        name: productName,
        price_money: {
          amount: Math.round(amount * 100),
          currency: "AUD",
        },
        location_id: sq.locationId,
      },
      checkout_options: {
        redirect_url: `${baseAppUrl}/payment/result?status=success&ref=${encodeURIComponent(linkId)}`,
        ask_for_shipping_address: false,
      },
    };
    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      payload.pre_populated_data = { buyer_email: cleanEmail };
    }

    const res = await fetch(`${sq.baseUrl}/v2/online-checkout/payment-links`, {
      method: "POST",
      headers: squareHeaders(sq.accessToken),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let sqMsg = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as {
          errors?: { category?: string; code?: string; detail?: string; field?: string }[];
        };
        const firstErr = errJson?.errors?.[0];
        if (firstErr) {
          sqMsg = [
            firstErr.detail || firstErr.code || `HTTP ${res.status}`,
            firstErr.code ? `[${firstErr.code}]` : "",
            firstErr.field ? `(field: ${firstErr.field})` : "",
          ]
            .filter(Boolean)
            .join(" ");
        }
      } catch {
        // ignore
      }
      if (res.status === 401) {
        throw new Error(
          `Square authentication failed (401): check SQUARE_ACCESS_TOKEN in Cloudflare Secrets. ${sqMsg}`
        );
      }
      if (res.status === 429) {
        throw new Error(
          `Square rate limit reached (429): please try again shortly. ${sqMsg}`
        );
      }
      throw new Error(`Square Checkout failed (${res.status}): ${sqMsg}`);
    }

    const data = (await res.json()) as {
      payment_link?: { id?: string; url?: string; long_url?: string; order_id?: string };
    };
    const pl = data.payment_link;
    if (!pl?.url || !pl?.order_id) {
      throw new Error("Square returned an incomplete payment link response.");
    }
    generatedUrl = pl.url;
    providerTxId = `sqord:${pl.order_id}:${pl.id || ""}`;
  } else if (cfg.paymentLinkBaseUrl) {
    const sep = cfg.paymentLinkBaseUrl.includes("?") ? "&" : "?";
    generatedUrl = `${cfg.paymentLinkBaseUrl}${sep}ref=${encodeURIComponent(
      linkId
    )}&amount=${amount.toFixed(2)}`;
  } else {
    throw new Error(
      "Square credentials (SQUARE_ACCESS_TOKEN & SQUARE_LOCATION_ID) are not configured."
    );
  }

  await db.insert(paymentLinks).values({
    id: linkId,
    leadId: leadId || resolvedLead?.id || null,
    jobId,
    purpose,
    provider: "SQUARE",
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
  // Fetch all prior verified/recorded payments for this job/lead so Balance Payment Requests show every payment breakdown
  const priorPaymentRows =
    jobId || resolvedLead?.id
      ? await db
          .select({
            kind: payments.kind,
            method: payments.method,
            amount: payments.amount,
            paidAt: payments.recordedAt,
            reference: payments.reference,
          })
          .from(payments)
          .where(
            jobId && resolvedLead?.id
              ? or(eq(payments.jobId, jobId), eq(payments.leadId, resolvedLead.id))
              : jobId
                ? eq(payments.jobId, jobId)
                : eq(payments.leadId, resolvedLead!.id)
          )
      : [];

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
        notes: resolvedLead.notes || job?.notes || null,
        priorPayments: priorPaymentRows,
        paymentUrlOrDetails: generatedUrl,
        provider: "SQUARE",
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
    } else if (ch === "SMS" && resolvedLead?.phone) {
      const isDepositLink = purpose.toUpperCase() === "DEPOSIT";
      const dueExGst = Number((amount / 1.1).toFixed(2));
      const dueGst = Number((amount - dueExGst).toFixed(2));
      const overallTotal = job?.totalAmount || resolvedLead.quotedAmount || 0;
      const totalPaidSoFar = Number(
        priorPaymentRows
          .reduce((sum, p) => sum + Number(p.amount || 0), 0)
          .toFixed(2)
      );
      const sandboxTag = isSquareSandboxMode() ? "[SANDBOX TEST]\n" : "";
      const smsLines = [
        `${sandboxTag}Dear ${resolvedLead.customerName},`,
        ``,
        isDepositLink
          ? `Please complete your Booking Deposit to confirm your Squeaky Kleaners Pty Ltd booking (Ref: ${refTag}):`
          : `Please complete your remaining Balance Payment for Squeaky Kleaners Pty Ltd (Ref: ${refTag}):`,
        ``,
        `Service: ${job?.serviceType || resolvedLead.serviceType}`,
        ...(overallTotal > 0
          ? [`Overall Total (Incl. GST): A$${overallTotal.toFixed(2)} AUD`]
          : []),
        ...(totalPaidSoFar > 0
          ? [`Amount Already Paid: -A$${totalPaidSoFar.toFixed(2)} AUD`]
          : []),
        `Amount Due Now: A$${amount.toFixed(2)} AUD (A$${dueExGst.toFixed(2)} + A$${dueGst.toFixed(2)} GST)`,
        ``,
        `Secure Payment Link (valid for 30 minutes):`,
        generatedUrl,
        ``,
        `Kind regards,`,
        `Squeaky Kleaners Pty Ltd | 02 9070 3139`,
      ];
      await sendNotification(db, {
        channel: ch,
        recipientContact: resolvedLead.phone,
        eventType: "PAYMENT_LINK_SENT",
        title: `Squeaky Kleaners Payment Link (${refTag})`,
        message: smsLines.join("\n"),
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
      provider: "SQUARE",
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
    provider: "SQUARE",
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

  let providerPaid = false;
  let providerExpired = isPaymentLinkExpired(link.createdAt);
  let txRef = link.providerTransactionId || `SQUARE-${link.id}`;
  let paidAmount = link.amount;
  let squarePaymentLinkIdToExpire: string | null = null;

  const sq = getSquareConfig();
  if (sq.accessToken && link.providerTransactionId?.startsWith("sqord:")) {
    const parts = link.providerTransactionId.split(":");
    const orderId = parts[1] || "";
    squarePaymentLinkIdToExpire = parts[2] || null;
    if (orderId) {
      try {
        const res = await fetch(
          `${sq.baseUrl}/v2/orders/${encodeURIComponent(orderId)}`,
          {
            method: "GET",
            headers: squareHeaders(sq.accessToken),
            cache: "no-store",
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            order?: {
              id?: string;
              state?: string;
              tenders?: {
                id?: string;
                payment_id?: string;
                amount_money?: { amount?: number };
              }[];
              total_money?: { amount?: number };
            };
          };
          const order = data.order;
          const tenders = order?.tenders || [];
          if (tenders.length > 0 || order?.state === "COMPLETED") {
            providerPaid = true;
            providerExpired = false;
            txRef = tenders[0]?.payment_id || tenders[0]?.id || orderId;
            const cents =
              order?.total_money?.amount ||
              tenders[0]?.amount_money?.amount ||
              0;
            if (cents > 0) {
              paidAmount = Number((cents / 100).toFixed(2));
            }
          } else if (order?.state === "CANCELED") {
            providerExpired = true;
          }
        }
      } catch {
        // Transient network error — keep current PENDING status
      }
    }
  } else if (
    process.env.STRIPE_SECRET_KEY &&
    link.providerTransactionId?.startsWith("cs_")
  ) {
    // Backward compatibility for any legacy pending Stripe Checkout session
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
          providerPaid = true;
          providerExpired = false;
          txRef = session.payment_intent || session.id || txRef;
          if (typeof session.amount_total === "number" && session.amount_total > 0) {
            paidAmount = Number((session.amount_total / 100).toFixed(2));
          }
        } else if (session.status === "expired") {
          providerExpired = true;
        }
      }
    } catch {
      // Transient network error — keep current PENDING status
    }
  }

  if (providerPaid) {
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
              extractPreferredDateIso(leadRow.preferredDate, leadRow.notes) ||
              getSydneyTodayIso();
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
              notes: `Auto-confirmed after Square deposit verification (${txRef})`,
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
          notes: `Auto-verified via Square Checkout (${link.id})`,
          isLocked: true,
          recordedById: resolvedActorId,
          recordedAt: now,
        });

        await logAudit(db, {
          actorId: resolvedActorId,
          action: "SQUARE_PAYMENT_AUTO_VERIFIED",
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

          if (
            nextJobStatus === "JOB_COMPLETED" ||
            nextJobStatus === "JOB_CLOSED"
          ) {
            await maybeSendJobReviewEmail(db, targetJobId);
          }
        }
      }

      // Immediately deactivate this paid Square link on Square's servers AND expire any
      // other open PENDING QR/links for the same lead/job so nobody can pay twice.
      await deactivateSquarePaymentLink(sq, squarePaymentLinkIdToExpire);
      await expirePendingPaymentLinksForEntity(db, {
        leadId: targetLeadId,
        jobId: targetJobId,
        purpose: link.purpose,
        excludeLinkId: link.id,
      });

      await notifyManagersAndOwners(db, {
        eventType: "PAYMENT_RECEIVED",
        title: `Square Payment Verified: A$${paidAmount.toFixed(2)} (${link.purpose})`,
        message: `Square transaction ${txRef} automatically verified for ${targetJobId || targetLeadId}.`,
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
        if (receiptLead) {
          // Automatically store Deposit or Final Tax Invoice with ATO sequential numbering
          let atoInvoiceNumber = `INV-${link.id}`;
          try {
            if (link.purpose === "DEPOSIT") {
              const savedInv = await upsertDepositInvoice(db, {
                leadId: receiptLeadId,
                jobId: targetJobId,
                customerName: receiptLead.customerName,
                customerEmail: receiptLead.email,
                customerPhone: receiptLead.phone,
                serviceAddress: receiptLead.address,
                serviceType: receiptLead.serviceType,
                preferredDate: receiptLead.preferredDate,
                depositAmountIncGst: paidAmount,
                paymentMethod: "SQUARE",
                paidAt: now,
                status: "PAID",
                notes: receiptLead.notes,
              });
              atoInvoiceNumber = savedInv.invoiceNumber;
            } else if (targetJobId) {
              const jobPayRows = await db
                .select()
                .from(payments)
                .where(eq(payments.jobId, targetJobId));
              const totalPaidSoFar = Number(
                jobPayRows.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
              );
              const targetJobRow = (
                await db.select().from(jobs).where(eq(jobs.id, targetJobId)).limit(1)
              )[0];
              const savedInv = await upsertFinalInvoice(db, {
                jobId: targetJobId,
                leadId: receiptLeadId,
                customerName: receiptLead.customerName,
                customerEmail: receiptLead.email,
                customerPhone: receiptLead.phone,
                serviceAddress: targetJobRow?.serviceAddress || receiptLead.address,
                serviceType: targetJobRow?.serviceType || receiptLead.serviceType,
                preferredDate: targetJobRow?.scheduledDate || receiptLead.preferredDate,
                totalIncGst: targetJobRow?.totalAmount || receiptLead.quotedAmount,
                amountPaid: Math.max(totalPaidSoFar, paidAmount),
                paymentMethod: "SQUARE",
                paidAt: now,
                notes: receiptLead.notes,
                lastSentTo: receiptLead.email,
              });
              atoInvoiceNumber = savedInv.invoiceNumber;
            }
          } catch {
            // Non-fatal: never block payment verification
          }

          if (receiptLead.email) {
            const emailContent = buildPaymentReceivedEmail({
              customerName: receiptLead.customerName,
              jobId: targetJobId,
              leadId: receiptLeadId,
              serviceType: receiptLead.serviceType,
              notes: receiptLead.notes,
              amount: paidAmount,
              jobTotal: receiptLead.quotedAmount,
              paymentKind: link.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
              paymentMethod: "ONLINE",
              reference: txRef,
            });
            const attachments = await buildPaymentInvoiceAttachment({
              invoiceNumber: atoInvoiceNumber,
              customerName: receiptLead.customerName,
              customerEmail: receiptLead.email,
              customerPhone: receiptLead.phone,
              serviceType: receiptLead.serviceType,
              serviceAddress: receiptLead.address,
              notes: receiptLead.notes,
              jobId: targetJobId,
              leadId: receiptLeadId,
              amountPaid: paidAmount,
              jobTotal: receiptLead.quotedAmount,
              paymentKind: link.purpose === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
              paymentMethod: "ONLINE",
              reference: txRef,
              paidAt: now,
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
              attachments,
            });
          }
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

  if (providerExpired) {
    // Deactivate the Square payment link on Square's servers so the QR/link genuinely expires after 30 minutes
    await deactivateSquarePaymentLink(sq, squarePaymentLinkIdToExpire);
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
  locationId: string | null;
  applicationId: string | null;
  message: string;
}

/**
 * Live-verifies the configured Square Access Token & Location against Square's /v2/locations endpoint.
 */
export async function checkStripeHealth(
  overrideMode?: SquareMode
): Promise<StripeHealthResult> {
  const sq = getSquareConfig(overrideMode);
  const hasPublishableKey = Boolean(sq.applicationId);

  if (!sq.accessToken) {
    return {
      ok: false,
      mode: "UNCONFIGURED",
      hasPublishableKey,
      locationId: sq.locationId || null,
      applicationId: sq.applicationId || null,
      message: "SQUARE_ACCESS_TOKEN is not configured.",
    };
  }

  const mode: "LIVE" | "TEST" = sq.isSandbox ? "TEST" : "LIVE";

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    const endpoint = sq.locationId
      ? `${sq.baseUrl}/v2/locations/${encodeURIComponent(sq.locationId)}`
      : `${sq.baseUrl}/v2/locations`;
    const res = await fetch(endpoint, {
      method: "GET",
      headers: squareHeaders(sq.accessToken),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const body = (await res.json().catch(() => null)) as {
        location?: { name?: string; status?: string };
        locations?: { name?: string; status?: string }[];
      } | null;
      const loc = body?.location || body?.locations?.[0];
      const locName = loc?.name ? ` — ${loc.name}` : "";
      return {
        ok: true,
        mode,
        hasPublishableKey,
        locationId: sq.locationId || null,
        applicationId: sq.applicationId || null,
        message: `Connected (${mode === "LIVE" ? "Production" : "Sandbox"}${locName})`,
      };
    }

    const body = (await res.json().catch(() => null)) as {
      errors?: { detail?: string; code?: string }[];
    } | null;
    const errMsg =
      body?.errors?.[0]?.detail || `Square returned HTTP ${res.status}`;
    return {
      ok: false,
      mode,
      hasPublishableKey,
      locationId: sq.locationId || null,
      applicationId: sq.applicationId || null,
      message: errMsg,
    };
  } catch (err) {
    return {
      ok: false,
      mode,
      hasPublishableKey,
      locationId: sq.locationId || null,
      applicationId: sq.applicationId || null,
      message:
        err instanceof Error && err.name === "AbortError"
          ? "Square API check timed out."
          : "Unable to reach Square API.",
    };
  }
}

/**
 * Sweeps all currently PENDING Square/Stripe payment links (up to 15 most recent)
 * in parallel so advance deposits & balance payments are verified and auto-booked
 * within seconds — even if nobody has the lead/job page open.
 */
export async function syncAllPendingPaymentLinks(
  db: Database
): Promise<{ checked: number; newlyPaid: number }> {
  const pendingRows = await db
    .select({ id: paymentLinks.id })
    .from(paymentLinks)
    .where(eq(paymentLinks.status, "PENDING"))
    .limit(15);

  if (pendingRows.length === 0) {
    return { checked: 0, newlyPaid: 0 };
  }

  let newlyPaid = 0;
  await Promise.all(
    pendingRows.map(async (row) => {
      try {
        const res = await syncStripePaymentLinkStatus(db, row.id, null);
        if (res && res.status === "PAID") {
          newlyPaid++;
        }
      } catch {
        // Non-fatal: continue checking remaining links
      }
    })
  );

  return { checked: pendingRows.length, newlyPaid };
}

async function deactivateSquarePaymentLink(
  sq: ReturnType<typeof getSquareConfig>,
  squarePaymentLinkId: string | null | undefined
): Promise<void> {
  if (!sq.accessToken || !squarePaymentLinkId) return;
  try {
    await fetch(
      `${sq.baseUrl}/v2/online-checkout/payment-links/${encodeURIComponent(
        squarePaymentLinkId
      )}`,
      {
        method: "DELETE",
        headers: squareHeaders(sq.accessToken),
      }
    );
  } catch {
    // Best-effort remote deactivation
  }
}

/**
 * Marks all remaining PENDING payment links for a lead/job (matching purpose)
 * as EXPIRED in D1 and deletes their Square Checkout links so the QR & URL
 * stop accepting payments immediately once paid (online or cash).
 */
export async function expirePendingPaymentLinksForEntity(
  db: Database,
  params: {
    leadId?: string | null;
    jobId?: string | null;
    purpose?: string | null;
    excludeLinkId?: string | null;
  }
): Promise<number> {
  const { leadId, jobId, purpose, excludeLinkId } = params;
  if (!leadId && !jobId) return 0;

  const targetMatch =
    leadId && jobId
      ? or(eq(paymentLinks.leadId, leadId), eq(paymentLinks.jobId, jobId))
      : leadId
        ? eq(paymentLinks.leadId, leadId)
        : eq(paymentLinks.jobId, jobId!);

  const pendingSiblings = await db
    .select()
    .from(paymentLinks)
    .where(and(eq(paymentLinks.status, "PENDING"), targetMatch));

  const toExpire = pendingSiblings.filter((row) => {
    if (excludeLinkId && row.id === excludeLinkId) return false;
    if (purpose && row.purpose !== purpose) return false;
    return true;
  });

  if (toExpire.length === 0) return 0;

  const sq = getSquareConfig();
  await Promise.all(
    toExpire.map(async (row) => {
      if (row.providerTransactionId?.startsWith("sqord:")) {
        const sqLinkId = row.providerTransactionId.split(":")[2] || null;
        await deactivateSquarePaymentLink(sq, sqLinkId);
      }
      await db
        .update(paymentLinks)
        .set({ status: "EXPIRED" })
        .where(
          and(eq(paymentLinks.id, row.id), eq(paymentLinks.status, "PENDING"))
        );
    })
  );

  return toExpire.length;
}
