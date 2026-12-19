import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { leadActivities, leads, users } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";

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

  // Already approved — idempotent success
  if (lead.quoteApprovedAt) {
    return NextResponse.json({
      ok: true,
      alreadyApproved: true,
      approvedAt: lead.quoteApprovedAt,
      leadId: lead.id,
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

  const authorId =
    lead.leadOwnerId ||
    lead.convertedById ||
    (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

  if (authorId) {
    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId: lead.id,
      authorId,
      type: "STATUS_CHANGE",
      summary: `Customer (${lead.customerName}) approved the Total Quote Invoice (A$${lead.quotedAmount.toFixed(2)}). Advance Deposit Gate is now UNLOCKED.`,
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
      message: `${lead.customerName} confirmed the A$${lead.quotedAmount.toFixed(2)} quote! The Advance Deposit Gate is now unlocked — you can send the $100 + GST deposit link.`,
      entityType: "LEAD",
      entityId: lead.id,
    });
  }

  // Also notify Managers & Owners
  await notifyManagersAndOwners(db, {
    eventType: "QUOTE_APPROVED",
    title: `Quote Approved: ${lead.customerName} (${lead.id})`,
    message: `${lead.customerName} confirmed the A$${lead.quotedAmount.toFixed(2)} quote via email link. Advance Deposit Gate unlocked.`,
    entityType: "LEAD",
    entityId: lead.id,
  });

  return NextResponse.json({
    ok: true,
    alreadyApproved: false,
    approvedAt: now,
    leadId: lead.id,
  });
}
