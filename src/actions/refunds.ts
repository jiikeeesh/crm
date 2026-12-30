"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, or } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  jobs,
  leads,
  payments,
  refundRequests,
  userGroups,
  users,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import { getSquareConfig, squareHeaders } from "@/lib/stripe-checkout";
import { syncSquareModeFromDb } from "@/lib/square-mode";
import { buildRefundProcessedEmail } from "@/lib/titan-smtp";

function makeRefundRequestId(): string {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `RFD-${yy}${mm}-${rand}`;
}

async function trySquareRefund(params: {
  squarePaymentId: string;
  amountAud: number;
  reason: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; refundId?: string; error?: string }> {
  const sq = getSquareConfig();
  if (!sq.accessToken) {
    return { ok: false, error: "Square access token not configured." };
  }
  const amountCents = Math.round(params.amountAud * 100);
  if (amountCents <= 0) {
    return { ok: false, error: "Refund amount must be greater than $0." };
  }

  try {
    const res = await fetch(`${sq.baseUrl}/v2/refunds`, {
      method: "POST",
      headers: squareHeaders(sq.accessToken),
      body: JSON.stringify({
        idempotency_key: params.idempotencyKey.slice(0, 45),
        payment_id: params.squarePaymentId,
        amount_money: {
          amount: amountCents,
          currency: "AUD",
        },
        reason: params.reason.slice(0, 190),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      refund?: { id?: string; status?: string };
      errors?: { detail?: string; code?: string }[];
    };
    if (!res.ok) {
      const msg =
        data.errors?.map((e) => e.detail || e.code).join("; ") ||
        `Square refund failed (HTTP ${res.status})`;
      return { ok: false, error: msg };
    }
    return { ok: true, refundId: data.refund?.id || "SQ_REFUND_OK" };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Square refund request failed.",
    };
  }
}

async function recalculateJobAndLeadStatusesAfterRefund(
  db: Database,
  params: {
    jobId: string | null;
    leadId: string | null;
    refundedKind: string;
    now: string;
  }
) {
  if (params.jobId) {
    const job = (
      await db.select().from(jobs).where(eq(jobs.id, params.jobId)).limit(1)
    )[0];
    if (job) {
      const allJobPayments = await db
        .select({ amount: payments.amount })
        .from(payments)
        .where(
          job.leadId
            ? or(eq(payments.jobId, job.id), eq(payments.leadId, job.leadId))
            : eq(payments.jobId, job.id)
        );
      const netCollected = Number(
        allJobPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0).toFixed(2)
      );
      const nextPaymentStatus =
        netCollected <= 0
          ? "UNPAID"
          : netCollected >= job.totalAmount
            ? "PAID"
            : "PARTIALLY_PAID";
      await db
        .update(jobs)
        .set({ paymentStatus: nextPaymentStatus, updatedAt: params.now })
        .where(eq(jobs.id, job.id));
    }
  }

  if (params.leadId && params.refundedKind === "DEPOSIT") {
    const lead = (
      await db.select().from(leads).where(eq(leads.id, params.leadId)).limit(1)
    )[0];
    if (lead) {
      const depositPayments = await db
        .select({ amount: payments.amount, kind: payments.kind })
        .from(payments)
        .where(eq(payments.leadId, lead.id));
      const netDeposit = Number(
        depositPayments
          .filter((p) => p.kind === "DEPOSIT" || p.kind === "REFUND")
          .reduce((sum, p) => sum + Number(p.amount || 0), 0)
          .toFixed(2)
      );
      if (netDeposit <= 0) {
        await db
          .update(leads)
          .set({
            depositStatus: "UNPAID",
            depositAmount: 0,
            updatedAt: params.now,
          })
          .where(eq(leads.id, lead.id));
      }
    }
  }
}

async function executeRefundInternal(params: {
  db: Database;
  actorId: string;
  actorName: string;
  originalPayment: typeof payments.$inferSelect;
  refundAmount: number;
  reason: string;
  skipSquareApi: boolean;
  requestId: string;
}): Promise<{
  ok: boolean;
  refundPaymentId?: string;
  providerRefundId?: string | null;
  error?: string;
}> {
  const { db, originalPayment, refundAmount, reason, skipSquareApi, requestId } =
    params;

  await syncSquareModeFromDb(db);

  let providerRefundId: string | null = null;
  const isOnlineSquare =
    originalPayment.method === "ONLINE" &&
    Boolean(originalPayment.reference) &&
    !skipSquareApi;

  if (isOnlineSquare && originalPayment.reference) {
    // Only call Square API if reference looks like a real Square payment ID (not a manual ref)
    const ref = originalPayment.reference.trim();
    const looksLikeSquarePaymentId =
      ref.length >= 16 && !ref.includes(" ") && !ref.startsWith("MANUAL");
    if (looksLikeSquarePaymentId) {
      const sqRes = await trySquareRefund({
        squarePaymentId: ref,
        amountAud: refundAmount,
        reason,
        idempotencyKey: `${requestId}-${originalPayment.id}`,
      });
      if (!sqRes.ok) {
        return {
          ok: false,
          error: `Square Refund API error: ${sqRes.error}. Tick "Record Ledger Refund Only" if already refunded in Square Dashboard.`,
        };
      }
      providerRefundId = sqRes.refundId || null;
    }
  }

  const now = new Date().toISOString();
  const refundPaymentId = await nextRecordId(db, "PAYMENT");

  await db.insert(payments).values({
    id: refundPaymentId,
    jobId: originalPayment.jobId,
    leadId: originalPayment.leadId,
    kind: "REFUND",
    method: originalPayment.method,
    amount: -Math.abs(Number(refundAmount.toFixed(2))),
    status: "VERIFIED",
    reference: providerRefundId || `REF-${originalPayment.id}`,
    notes: `Refund of ${originalPayment.id} (${originalPayment.kind}): ${reason}`,
    recordedById: params.actorId,
    recordedAt: now,
    isLocked: true,
  });

  await recalculateJobAndLeadStatusesAfterRefund(db, {
    jobId: originalPayment.jobId,
    leadId: originalPayment.leadId,
    refundedKind: originalPayment.kind,
    now,
  });

  // Automatically email the customer confirming their refund (non-fatal)
  try {
    let targetLeadId = originalPayment.leadId;
    let serviceType: string | null = null;
    if (originalPayment.jobId) {
      const jobRow = (
        await db
          .select({ leadId: jobs.leadId, serviceType: jobs.serviceType })
          .from(jobs)
          .where(eq(jobs.id, originalPayment.jobId))
          .limit(1)
      )[0];
      if (jobRow) {
        if (!targetLeadId) targetLeadId = jobRow.leadId;
        serviceType = jobRow.serviceType;
      }
    }
    const leadRow = targetLeadId
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, targetLeadId))
            .limit(1)
        )[0]
      : null;

    if (leadRow?.email && leadRow.email.includes("@")) {
      const emailContent = buildRefundProcessedEmail({
        customerName: leadRow.customerName,
        refundPaymentId,
        originalPaymentId: originalPayment.id,
        originalPaymentKind: originalPayment.kind,
        paymentMethod: originalPayment.method,
        refundAmount: Number(refundAmount.toFixed(2)),
        reason,
        serviceType: serviceType || leadRow.serviceType,
        jobId: originalPayment.jobId,
        leadId: targetLeadId,
        providerRefundId,
      });
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: leadRow.email,
        eventType: "PAYMENT_REFUND_EMAIL",
        title: emailContent.subject,
        message: emailContent.text,
        html: emailContent.html,
        entityType: originalPayment.jobId ? "JOB" : "PAYMENT",
        entityId: originalPayment.jobId || refundPaymentId,
        senderProfile: "SALES",
      });
    }
  } catch {
    // Non-fatal: refund is already recorded
  }

  return { ok: true, refundPaymentId, providerRefundId };
}

/**
 * Called from the Double-Confirmation Refund Modal on Job Board, Leads, or Finance.
 * - Admin (OWNER) & Developer (`payments:refund_approve`): processes the refund immediately.
 * - Sales Rep / Manager (`payments:refund_request`): submits a PENDING refund request
 *   for Admin or Developer approval and notifies them.
 */
export async function submitRefundSafeAction(formData: FormData): Promise<{
  ok: boolean;
  mode?: "DIRECT_REFUNDED" | "REQUESTED";
  message?: string;
  error?: string;
}> {
  try {
    const actor = await requireUser();
    const canApprove = hasPermission(actor, "payments:refund_approve");
    const canRequest = hasPermission(actor, "payments:refund_request");
    if (!canApprove && !canRequest) {
      return { ok: false, error: "You do not have permission to request or issue refunds." };
    }

    const db = await getDb();
    const paymentId = String(formData.get("paymentId") || "").trim();
    const amountRaw = Number(formData.get("amount") || 0);
    const reason = String(formData.get("reason") || "").trim();
    const skipSquareApi = formData.get("skipSquareApi") === "true";

    if (!paymentId) return { ok: false, error: "Payment ID is required." };
    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      return { ok: false, error: "Refund amount must be greater than $0.00." };
    }
    if (reason.length < 3) {
      return { ok: false, error: "Please enter a clear refund reason." };
    }

    const originalPayment = (
      await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
    )[0];
    if (!originalPayment) {
      return { ok: false, error: "Original payment record not found." };
    }
    if (originalPayment.amount <= 0 || originalPayment.kind === "REFUND") {
      return { ok: false, error: "Refund entries cannot be refunded again." };
    }

    // Check already approved/pending refund totals for this payment
    const existingReqs = await db
      .select()
      .from(refundRequests)
      .where(eq(refundRequests.paymentId, paymentId));

    const alreadyPending = existingReqs.find((r) => r.status === "PENDING");
    if (alreadyPending) {
      return {
        ok: false,
        error: `A refund request (${alreadyPending.id}) is already pending Admin/Developer approval for this payment.`,
      };
    }

    const alreadyRefunded = existingReqs
      .filter((r) => r.status === "APPROVED")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const remainingRefundable = Number(
      Math.max(0, originalPayment.amount - alreadyRefunded).toFixed(2)
    );

    if (amountRaw > remainingRefundable + 0.001) {
      return {
        ok: false,
        error: `Refund amount (A$${amountRaw.toFixed(2)}) exceeds remaining refundable amount (A$${remainingRefundable.toFixed(2)}).`,
      };
    }

    const now = new Date().toISOString();
    const requestId = makeRefundRequestId();

    // Direct Refund if actor is Admin (OWNER) or Developer
    if (canApprove) {
      const exec = await executeRefundInternal({
        db,
        actorId: actor.id,
        actorName: actor.name,
        originalPayment,
        refundAmount: amountRaw,
        reason,
        skipSquareApi,
        requestId,
      });
      if (!exec.ok) {
        return { ok: false, error: exec.error };
      }

      await db.insert(refundRequests).values({
        id: requestId,
        paymentId: originalPayment.id,
        jobId: originalPayment.jobId,
        leadId: originalPayment.leadId,
        amount: Number(amountRaw.toFixed(2)),
        originalAmount: originalPayment.amount,
        paymentKind: originalPayment.kind,
        paymentMethod: originalPayment.method,
        reason,
        status: "APPROVED",
        requestedById: actor.id,
        requestedAt: now,
        reviewedById: actor.id,
        reviewedAt: now,
        reviewNotes: skipSquareApi
          ? "Direct refund (ledger only)"
          : "Direct refund approved & processed",
        refundPaymentId: exec.refundPaymentId || null,
        providerRefundId: exec.providerRefundId || null,
      });

      await logAudit(db, {
        actorId: actor.id,
        action: "REFUND_APPROVED",
        entityType: "REFUND",
        entityId: requestId,
        details: {
          paymentId: originalPayment.id,
          refundPaymentId: exec.refundPaymentId,
          providerRefundId: exec.providerRefundId,
          amount: amountRaw,
          reason,
        },
      });

      revalidatePath("/finance");
      revalidatePath("/jobs");
      if (originalPayment.jobId) revalidatePath(`/jobs/${originalPayment.jobId}`);
      if (originalPayment.leadId) revalidatePath(`/leads/${originalPayment.leadId}`);
      revalidatePath("/admin");

      return {
        ok: true,
        mode: "DIRECT_REFUNDED",
        message: `Refund of A$${amountRaw.toFixed(2)} processed (${exec.refundPaymentId}).`,
      };
    }

    // Otherwise (Sales Rep / Manager): create PENDING refund request for Admin/Developer approval
    await db.insert(refundRequests).values({
      id: requestId,
      paymentId: originalPayment.id,
      jobId: originalPayment.jobId,
      leadId: originalPayment.leadId,
      amount: Number(amountRaw.toFixed(2)),
      originalAmount: originalPayment.amount,
      paymentKind: originalPayment.kind,
      paymentMethod: originalPayment.method,
      reason,
      status: "PENDING",
      requestedById: actor.id,
      requestedAt: now,
    });

    await logAudit(db, {
      actorId: actor.id,
      action: "REFUND_REQUESTED",
      entityType: "REFUND",
      entityId: requestId,
      details: {
        paymentId: originalPayment.id,
        jobId: originalPayment.jobId,
        leadId: originalPayment.leadId,
        amount: amountRaw,
        reason,
      },
    });

    // Notify all active OWNER (Admin) & DEVELOPER accounts
    const approverRoles = await db
      .select({ userId: userGroups.userId })
      .from(userGroups)
      .where(inArray(userGroups.groupId, ["OWNER", "DEVELOPER"]));
    const approverIds = [...new Set(approverRoles.map((r) => r.userId))];
    if (approverIds.length > 0) {
      const approvers = await db
        .select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(inArray(users.id, approverIds));
      for (const ap of approvers.filter((u) => u.isActive)) {
        await sendNotification(db, {
          channel: "IN_APP",
          recipientUserId: ap.id,
          eventType: "REFUND_REQUESTED",
          entityType: "REFUND",
          entityId: requestId,
          title: `Refund Approval Needed: A$${amountRaw.toFixed(2)} (${originalPayment.jobId || originalPayment.leadId || originalPayment.id})`,
          message: `${actor.name} requested a A$${amountRaw.toFixed(2)} refund for ${originalPayment.kind} payment ${originalPayment.id}. Reason: "${reason}". Review in Settings → Permissions & Approvals.`,
        });
      }
    }

    revalidatePath("/finance");
    revalidatePath("/jobs");
    if (originalPayment.jobId) revalidatePath(`/jobs/${originalPayment.jobId}`);
    if (originalPayment.leadId) revalidatePath(`/leads/${originalPayment.leadId}`);
    revalidatePath("/admin");

    return {
      ok: true,
      mode: "REQUESTED",
      message: `Refund request ${requestId} submitted — awaiting Admin or Developer approval.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not submit refund.",
    };
  }
}

/**
 * Admin (OWNER) or Developer approves a PENDING refund request (with Double Confirmation).
 */
export async function approveRefundRequestSafeAction(formData: FormData): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const actor = await requireUser();
    if (!hasPermission(actor, "payments:refund_approve")) {
      return {
        ok: false,
        error: "Only Admin (Owner) or Developer can approve and process refunds.",
      };
    }

    const db = await getDb();
    const requestId = String(formData.get("requestId") || "").trim();
    const reviewNotes = String(formData.get("reviewNotes") || "").trim() || null;
    const skipSquareApi = formData.get("skipSquareApi") === "true";

    if (!requestId) return { ok: false, error: "Refund request ID is required." };

    const reqRow = (
      await db
        .select()
        .from(refundRequests)
        .where(
          and(
            eq(refundRequests.id, requestId),
            eq(refundRequests.status, "PENDING")
          )
        )
        .limit(1)
    )[0];
    if (!reqRow) {
      return { ok: false, error: "Pending refund request not found or already handled." };
    }

    const originalPayment = (
      await db
        .select()
        .from(payments)
        .where(eq(payments.id, reqRow.paymentId))
        .limit(1)
    )[0];
    if (!originalPayment) {
      return { ok: false, error: "Original payment record no longer exists." };
    }

    const exec = await executeRefundInternal({
      db,
      actorId: actor.id,
      actorName: actor.name,
      originalPayment,
      refundAmount: reqRow.amount,
      reason: reqRow.reason,
      skipSquareApi,
      requestId: reqRow.id,
    });
    if (!exec.ok) {
      return { ok: false, error: exec.error };
    }

    const now = new Date().toISOString();
    await db
      .update(refundRequests)
      .set({
        status: "APPROVED",
        reviewedById: actor.id,
        reviewedAt: now,
        reviewNotes,
        refundPaymentId: exec.refundPaymentId || null,
        providerRefundId: exec.providerRefundId || null,
      })
      .where(eq(refundRequests.id, reqRow.id));

    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: reqRow.requestedById,
      eventType: "REFUND_APPROVED",
      entityType: "REFUND",
      entityId: reqRow.id,
      title: `Refund Approved: A$${reqRow.amount.toFixed(2)} (${reqRow.jobId || reqRow.leadId || reqRow.paymentId})`,
      message: `${actor.name} approved and processed your refund request ${reqRow.id} (${exec.refundPaymentId}).`,
    });

    await logAudit(db, {
      actorId: actor.id,
      action: "REFUND_APPROVED",
      entityType: "REFUND",
      entityId: reqRow.id,
      details: {
        paymentId: reqRow.paymentId,
        refundPaymentId: exec.refundPaymentId,
        providerRefundId: exec.providerRefundId,
        amount: reqRow.amount,
        reviewNotes,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/finance");
    revalidatePath("/jobs");
    if (reqRow.jobId) revalidatePath(`/jobs/${reqRow.jobId}`);
    if (reqRow.leadId) revalidatePath(`/leads/${reqRow.leadId}`);

    return {
      ok: true,
      message: `Refund ${reqRow.id} approved and recorded (${exec.refundPaymentId}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not approve refund.",
    };
  }
}

/**
 * Admin (OWNER) or Developer rejects a PENDING refund request.
 */
export async function rejectRefundRequestSafeAction(formData: FormData): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const actor = await requireUser();
    if (!hasPermission(actor, "payments:refund_approve")) {
      return {
        ok: false,
        error: "Only Admin (Owner) or Developer can reject refund requests.",
      };
    }

    const db = await getDb();
    const requestId = String(formData.get("requestId") || "").trim();
    const reviewNotes = String(formData.get("reviewNotes") || "").trim() || "Rejected by Admin";

    const reqRow = (
      await db
        .select()
        .from(refundRequests)
        .where(
          and(
            eq(refundRequests.id, requestId),
            eq(refundRequests.status, "PENDING")
          )
        )
        .limit(1)
    )[0];
    if (!reqRow) {
      return { ok: false, error: "Pending refund request not found." };
    }

    const now = new Date().toISOString();
    await db
      .update(refundRequests)
      .set({
        status: "REJECTED",
        reviewedById: actor.id,
        reviewedAt: now,
        reviewNotes,
      })
      .where(eq(refundRequests.id, reqRow.id));

    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: reqRow.requestedById,
      eventType: "REFUND_REJECTED",
      entityType: "REFUND",
      entityId: reqRow.id,
      title: `Refund Request Rejected (${reqRow.id})`,
      message: `${actor.name} rejected your A$${reqRow.amount.toFixed(2)} refund request. Note: ${reviewNotes}`,
    });

    await logAudit(db, {
      actorId: actor.id,
      action: "REFUND_REJECTED",
      entityType: "REFUND",
      entityId: reqRow.id,
      details: { paymentId: reqRow.paymentId, amount: reqRow.amount, reviewNotes },
    });

    revalidatePath("/admin");
    revalidatePath("/finance");
    revalidatePath("/jobs");
    if (reqRow.jobId) revalidatePath(`/jobs/${reqRow.jobId}`);
    if (reqRow.leadId) revalidatePath(`/leads/${reqRow.leadId}`);

    return { ok: true, message: `Refund request ${reqRow.id} rejected.` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not reject refund request.",
    };
  }
}
