import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { leadActivities, leads, paymentLinks, users } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import {
  createStripeCheckoutLink,
  DEPOSIT_TOTAL_AUD,
  getPaymentLinkExpiresAt,
  isPaymentLinkExpired,
} from "@/lib/stripe-checkout";

export interface QuoteApprovalResult {
  found: boolean;
  alreadyApproved: boolean;
  alreadyPaid: boolean;
  leadId?: string;
  customerName?: string;
  approvedAt?: string;
  depositLink: {
    id: string;
    url: string;
    amount: number;
    expiresAt: string;
    emailedTo: string | null;
  } | null;
}

/**
 * Approves a customer quote by token and immediately ensures an active A$110.00
 * Square Advance Deposit checkout link exists so the customer can be redirected
 * straight to Square Checkout in one click (no intermediate confirmation page).
 */
export async function approveQuoteAndGetCheckoutLink(
  db: Database,
  rawToken: string
): Promise<QuoteApprovalResult> {
  const cleanToken = (rawToken || "").trim();
  if (!cleanToken) {
    return { found: false, alreadyApproved: false, alreadyPaid: false, depositLink: null };
  }

  const lead = (
    await db
      .select()
      .from(leads)
      .where(eq(leads.quoteApprovalToken, cleanToken))
      .limit(1)
  )[0];

  if (!lead) {
    return { found: false, alreadyApproved: false, alreadyPaid: false, depositLink: null };
  }

  const alreadyPaid =
    lead.depositStatus === "VERIFIED" || lead.status === "BOOKED";

  const authorId =
    lead.leadOwnerId ||
    lead.convertedById ||
    (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

  const existingDepositLinks = await db
    .select()
    .from(paymentLinks)
    .where(
      and(
        eq(paymentLinks.leadId, lead.id),
        eq(paymentLinks.purpose, "DEPOSIT"),
        eq(paymentLinks.status, "PENDING")
      )
    )
    .orderBy(desc(paymentLinks.createdAt))
    .limit(1);

  const activeExisting =
    existingDepositLinks[0] &&
    !isPaymentLinkExpired(existingDepositLinks[0].createdAt)
      ? existingDepositLinks[0]
      : null;

  let depositLink: QuoteApprovalResult["depositLink"] = activeExisting
    ? {
        id: activeExisting.id,
        url: activeExisting.url,
        amount: activeExisting.amount,
        expiresAt: getPaymentLinkExpiresAt(activeExisting.createdAt),
        emailedTo: lead.email || null,
      }
    : null;

  const wasAlreadyApproved = Boolean(lead.quoteApprovedAt);
  const now = new Date().toISOString();

  if (!wasAlreadyApproved) {
    await db
      .update(leads)
      .set({
        quoteApprovedAt: now,
        status:
          lead.status === "BOOKED" || lead.status === "DEPOSIT_PENDING"
            ? lead.status
            : "DEPOSIT_PENDING",
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));
  }

  if (!depositLink && authorId && !alreadyPaid) {
    try {
      const autoChannels: ("EMAIL" | "SMS")[] = [];
      if (lead.email) autoChannels.push("EMAIL");
      if (lead.phone) autoChannels.push("SMS");
      const created = await createStripeCheckoutLink(db, {
        actorId: authorId,
        leadId: lead.id,
        purpose: "DEPOSIT",
        amount: DEPOSIT_TOTAL_AUD,
        sendChannels: autoChannels,
      });
      depositLink = {
        id: created.id,
        url: created.url,
        amount: created.amount,
        expiresAt: created.expiresAt,
        emailedTo: created.emailedTo,
      };
    } catch {
      // Non-fatal: quote remains approved
    }
  }

  if (!wasAlreadyApproved && authorId) {
    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId: lead.id,
      authorId,
      type: "STATUS_CHANGE",
      summary: depositLink
        ? `Customer clicked "Proceed Further" on quote email (A$${lead.quotedAmount.toFixed(2)}) — redirected straight to Square A$110.00 deposit checkout (${depositLink.id})`
        : `Customer clicked "Proceed Further" on quote email (A$${lead.quotedAmount.toFixed(2)})`,
      createdAt: now,
    });

    await logAudit(db, {
      actorId: authorId,
      action: "LEAD_QUOTE_APPROVED_BY_CUSTOMER",
      entityType: "LEAD",
      entityId: lead.id,
      details: {
        customerName: lead.customerName,
        quotedAmount: lead.quotedAmount,
        depositLinkId: depositLink?.id || null,
      },
    });

    if (lead.leadOwnerId) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: lead.leadOwnerId,
        eventType: "QUOTE_APPROVED",
        title: `Customer Proceeded on Quote ${lead.id}`,
        message: `${lead.customerName} clicked Proceed Further on quote ${lead.id} (A$${lead.quotedAmount.toFixed(2)}) and was sent directly to Square A$110.00 deposit checkout.`,
        entityType: "LEAD",
        entityId: lead.id,
      });
    }

    await notifyManagersAndOwners(db, {
      eventType: "QUOTE_APPROVED",
      title: `Customer Proceeded on Quote ${lead.id}`,
      message: `${lead.customerName} approved quote ${lead.id} (A$${lead.quotedAmount.toFixed(2)}) and was redirected directly to Square A$110.00 deposit checkout.`,
      entityType: "LEAD",
      entityId: lead.id,
    });
  }

  return {
    found: true,
    alreadyApproved: wasAlreadyApproved,
    alreadyPaid,
    leadId: lead.id,
    customerName: lead.customerName,
    approvedAt: lead.quoteApprovedAt || now,
    depositLink,
  };
}
