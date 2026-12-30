import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { leadActivities, leads } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import { buildLeadQuoteInvoiceEmail } from "@/lib/titan-smtp";
import { generateLeadQuoteInvoicePdf } from "@/lib/quote-pdf";
import { getAppBaseUrl } from "@/lib/app-url";
import { sendQuoteSentSms } from "@/lib/sms-automation";
import { syncSquareModeFromDb } from "@/lib/square-mode";

/**
 * Returns true if the lead's service is End of Lease Cleaning, House Cleaning,
 * Airbnb Cleaning, Carpet Cleaning, or Oven / BBQ Cleaning (eligible for immediate
 * automatic Quote PDF + Email + SMS dispatch).
 */
export function isAutoQuoteService(serviceType: string | null | undefined): boolean {
  const s = String(serviceType || "").trim().toLowerCase();
  if (!s) return false;
  return /end\s*of\s*lease|bond\s*clean|vacate\s*clean|house\s*clean|air\s*bnb|airbnb|carpet|oven|bbq/.test(s);
}

function generateQuoteApprovalToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Automatically sends the official Squeaky Kleaners Quote email + attached PDF
 * (with 10% GST, $100 advance deposit clause, Terms & Conditions page, and
 * "Proceed Further →" approval link) whenever a new End of Lease or Carpet
 * lead is created with a valid email and positive quoted amount.
 */
export async function maybeAutoSendLeadQuote(
  db: Database,
  params: {
    leadId: string;
    actorId: string;
    customerName: string;
    email: string | null;
    phone: string;
    serviceType: string;
    serviceAddress: string;
    preferredDate: string | null;
    notes?: string | null;
    quotedAmount: number;
    sourceLabel?: string;
  }
): Promise<{ sent: boolean; reason?: string }> {
  if (!isAutoQuoteService(params.serviceType)) {
    return { sent: false, reason: "service_not_eligible" };
  }
  const email = (params.email || "").trim();
  if (!email || !email.includes("@")) {
    return { sent: false, reason: "missing_email" };
  }
  const total = Number(params.quotedAmount);
  if (!Number.isFinite(total) || total <= 0) {
    return { sent: false, reason: "missing_quoted_amount" };
  }

  await syncSquareModeFromDb(db);
  const now = new Date().toISOString();
  const token = generateQuoteApprovalToken();
  const baseAppUrl = await getAppBaseUrl();
  const approvalUrl = `${baseAppUrl}/quote/approve/${token}`;

  const emailContent = buildLeadQuoteInvoiceEmail({
    customerName: params.customerName,
    leadId: params.leadId,
    serviceType: params.serviceType,
    serviceAddress: params.serviceAddress,
    preferredDate: params.preferredDate,
    notes: params.notes || null,
    totalAmount: total,
    approvalUrl,
  });

  const pdfBytes = await generateLeadQuoteInvoicePdf({
    leadId: params.leadId,
    customerName: params.customerName,
    customerEmail: email,
    customerPhone: params.phone,
    serviceType: params.serviceType,
    serviceAddress: params.serviceAddress,
    preferredDate: params.preferredDate,
    notes: params.notes || null,
    totalAmount: total,
    issuedAt: now,
    approvalUrl,
  });
  const pdfBase64 = Buffer.from(pdfBytes).toString("base64");
  const pdfFilename = `Squeaky-Kleaners-Quote-${params.leadId}.pdf`;

  await sendNotification(db, {
    channel: "EMAIL",
    recipientContact: email,
    eventType: "LEAD_QUOTE_INVOICE_SENT",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "LEAD",
    entityId: params.leadId,
    senderProfile: "SALES",
    attachments: [
      {
        filename: pdfFilename,
        contentType: "application/pdf",
        base64: pdfBase64,
      },
    ],
  });

  // Automatically send BOTH Email AND full Quote SMS with exact itemized breakdown + Proceed link
  await sendQuoteSentSms(db, {
    leadId: params.leadId,
    customerName: params.customerName,
    phone: params.phone,
    email,
    serviceType: params.serviceType,
    serviceAddress: params.serviceAddress,
    preferredDate: params.preferredDate,
    notes: params.notes || null,
    totalInclGst: total,
    approvalUrl,
  });

  await db
    .update(leads)
    .set({
      quoteApprovalToken: token,
      quoteSentAt: now,
      status: "QUOTED",
      updatedAt: now,
    })
    .where(eq(leads.id, params.leadId));

  const actId = await nextRecordId(db, "ACTIVITY");
  await db.insert(leadActivities).values({
    id: actId,
    leadId: params.leadId,
    authorId: params.actorId,
    type: "EMAIL",
    summary: `Auto-sent official Quote PDF (A$${total.toFixed(2)} incl. GST) for ${params.serviceType} to ${email}${params.sourceLabel ? ` (${params.sourceLabel})` : ""}.`,
    shiftLabel: "Auto-Quote Sent",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: params.actorId,
    action: "LEAD_AUTO_QUOTE_SENT",
    entityType: "LEAD",
    entityId: params.leadId,
    details: {
      email,
      serviceType: params.serviceType,
      quotedAmount: total,
      approvalUrl,
      sourceLabel: params.sourceLabel || "Lead Created",
    },
  });

  return { sent: true };
}
