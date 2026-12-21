import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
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

export async function POST(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cleanToken = (token || "").trim();
  if (!cleanToken) {
    return NextResponse.json({ error: "Invalid link." }, { status: 400 });
  }

  const db = await getDb();
  const lead = (
    await db
      .select()
      .from(leads)
      .where(eq(leads.quoteApprovalToken, cleanToken))
      .limit(1)
  )[0];

  if (!lead) {
    return NextResponse.json(
      { error: "Quote approval link not found or expired." },
      { status: 404 }
    );
  }

  const authorId =
    lead.leadOwnerId ||
    lead.convertedById ||
    (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

  // Check if there is already an active (non-expired) PENDING deposit payment link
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

  // Already approved — return existing active deposit link if available (or create one if unpaid & expired)
  if (lead.quoteApprovedAt) {
    let depositLink = activeExisting
      ? {
          id: activeExisting.id,
          url: activeExisting.url,
          amount: activeExisting.amount,
          expiresAt: getPaymentLinkExpiresAt(activeExisting.createdAt),
          emailedTo: lead.email || null,
        }
      : null;

    if (
      !depositLink &&
      authorId &&
      lead.depositStatus !== "VERIFIED" &&
      lead.status !== "BOOKED"
    ) {
      try {
        const created = await createStripeCheckoutLink(db, {
          actorId: authorId,
          leadId: lead.id,
          purpose: "DEPOSIT",
          amount: DEPOSIT_TOTAL_AUD,
          sendChannels: lead.email ? ["EMAIL"] : [],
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

    return NextResponse.json({
      ok: true,
      alreadyApproved: true,
      approvedAt: lead.quoteApprovedAt,
      leadId: lead.id,
      depositLink,
    });
  }

  const now = new Date().toISOString();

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

  // Automatically generate & email the A$110.00 ($100 + 10% GST) Square Advance Deposit Link & QR
  let depositLink: {
    id: string;
    url: string;
    amount: number;
    expiresAt: string;
    emailedTo: string | null;
  } | null = activeExisting
    ? {
        id: activeExisting.id,
        url: activeExisting.url,
        amount: activeExisting.amount,
        expiresAt: getPaymentLinkExpiresAt(activeExisting.createdAt),
        emailedTo: lead.email || null,
      }
    : null;

  if (
    !depositLink &&
    authorId &&
    lead.depositStatus !== "VERIFIED" &&
    lead.status !== "BOOKED"
  ) {
    try {
      const created = await createStripeCheckoutLink(db, {
        actorId: authorId,
        leadId: lead.id,
        purpose: "DEPOSIT",
        amount: DEPOSIT_TOTAL_AUD,
        sendChannels: lead.email ? ["EMAIL"] : [],
      });
      depositLink = {
        id: created.id,
        url: created.url,
        amount: created.amount,
        expiresAt: created.expiresAt,
        emailedTo: created.emailedTo,
      };
    } catch {
      // Do not fail customer approval if Square/email temporarily errors; staff can resend from Lead page
    }
  }

  if (authorId) {
    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId: lead.id,
      authorId,
      type: "STATUS_CHANGE",
      summary: depositLink
        ? `Customer (${lead.customerName}) approved the Total Quote (A$${lead.quotedAmount.toFixed(2)}). Advance Deposit Gate UNLOCKED and A$110.00 ($100 + 10% GST) Square payment link & QR (${depositLink.id}) were automatically emailed to ${lead.email || "customer"}.`
        : `Customer (${lead.customerName}) approved the Total Quote (A$${lead.quotedAmount.toFixed(2)}). Advance Deposit Gate is now UNLOCKED.`,
      shiftLabel: "Customer Approved",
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
        approvedAt: now,
        autoDepositLinkId: depositLink?.id || null,
      },
    });
  }

  // Notify Lead Owner & Converted/Assisted Sales Reps directly
  const directRecipients = Array.from(
    new Set(
      [lead.leadOwnerId, lead.convertedById, lead.assistedById].filter(
        Boolean
      ) as string[]
    )
  );
  for (const uid of directRecipients) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: uid,
      eventType: "QUOTE_APPROVED",
      title: `Quote Approved: ${lead.customerName} (${lead.id})`,
      message: depositLink
        ? `${lead.customerName} approved the A$${lead.quotedAmount.toFixed(2)} quote! The A$110.00 ($100 + 10% GST) Square deposit link & QR (${depositLink.id}) were automatically emailed to them.`
        : `${lead.customerName} confirmed the A$${lead.quotedAmount.toFixed(2)} quote! The Advance Deposit Gate is now unlocked — you can send the $100 + GST deposit link.`,
      entityType: "LEAD",
      entityId: lead.id,
    });
  }

  // Also notify Managers & Owners
  await notifyManagersAndOwners(db, {
    eventType: "QUOTE_APPROVED",
    title: `Quote Approved: ${lead.customerName} (${lead.id})`,
    message: depositLink
      ? `${lead.customerName} confirmed the A$${lead.quotedAmount.toFixed(2)} quote. Square deposit link & QR (A$110.00) were automatically sent.`
      : `${lead.customerName} confirmed the A$${lead.quotedAmount.toFixed(2)} quote via email link. Advance Deposit Gate unlocked.`,
    entityType: "LEAD",
    entityId: lead.id,
  });

  return NextResponse.json({
    ok: true,
    alreadyApproved: false,
    approvedAt: now,
    leadId: lead.id,
    depositLink,
  });
}
