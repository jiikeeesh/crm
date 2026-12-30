import type { Database } from "@/db";
import { sendNotification } from "@/lib/notifications";
import { normalizeDialablePhone } from "@/lib/ringotel";
import {
  buildItemizedQuoteRows,
  getFloorAccessLabel,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
import { isSquareSandboxMode } from "@/lib/square-mode";

export const GOOGLE_REVIEW_LINK =
  "https://www.google.com/search?q=Squeaky+Kleaners+Sydney+reviews#lrd=0x237be1c91b098c6d:0x133779431bba3247,3,,,,";

function firstName(fullName?: string | null): string {
  const clean = String(fullName || "").trim();
  if (!clean) return "there";
  return clean.split(/\s+/)[0] || "there";
}

function fmtAud(amount: number): string {
  return `A$${amount.toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * 1. Lead Created — Thank You SMS
 */
export function buildLeadThankYouSms(params: {
  customerName: string;
  serviceType: string;
}): string {
  return [
    `Hi ${firstName(params.customerName)},`,
    ``,
    `Thank you for contacting Squeaky Kleaners! We have received your enquiry for ${params.serviceType || "cleaning services"} and our Sydney team will be in touch shortly.`,
    ``,
    `Need us sooner? Call 02 9070 3139.`,
    `— Squeaky Kleaners Pty Ltd`,
  ].join("\n");
}

/**
 * 2. Quote Sent — Clean, Scannable Quote Details + Direct "Proceed Further" Link SMS
 * Uses clear section spacing and one item per line so it reads cleanly on mobile.
 */
export function buildQuoteSentSms(params: {
  leadId?: string;
  customerName: string;
  serviceType: string;
  serviceAddress?: string | null;
  preferredDate?: string | null;
  notes?: string | null;
  totalInclGst: number;
  email?: string | null;
  approvalUrl?: string | null;
}): string {
  const totalIncl = Number((params.totalInclGst || 0).toFixed(2));
  const exGst = Number((totalIncl / 1.1).toFixed(2));
  const gst = Number((totalIncl - exGst).toFixed(2));
  const scope = parseQuoteScopeDetails(params.notes);
  const rows =
    totalIncl > 0
      ? buildItemizedQuoteRows({
          serviceTitle: params.serviceType || "Cleaning Service",
          serviceAddress: params.serviceAddress,
          totalInclGst: totalIncl,
          scope,
        })
      : [];

  const sandboxPrefix = isSquareSandboxMode() ? "[SANDBOX TEST]\n" : "";
  const lines: string[] = [
    `${sandboxPrefix}Hi ${firstName(params.customerName)},`,
    ``,
    `Here is your Squeaky Kleaners quote${params.leadId ? ` (${params.leadId})` : ""}:`,
    ``,
    `Service: ${params.serviceType || "Cleaning Service"}`,
  ];

  if (params.serviceAddress) {
    lines.push(`Address: ${params.serviceAddress}`);
  }
  if (params.preferredDate) {
    lines.push(`Preferred Date: ${params.preferredDate}`);
  }
  if (scope.floor) {
    lines.push(`${getFloorAccessLabel(params.serviceType, scope.floor)}: ${scope.floor}`);
  }

  if (rows.length > 1) {
    lines.push(``);
    lines.push(`Items (Excl. GST):`);
    for (const r of rows) {
      lines.push(
        `- ${r.qty !== "1" ? `${r.qty}x ` : ""}${r.title}: A$${r.unitExGst.toFixed(2)}`
      );
    }
  } else if (scope.items.length > 0) {
    lines.push(``);
    lines.push(`Items Included:`);
    for (const item of scope.items) {
      lines.push(`- ${item}`);
    }
  }

  if (totalIncl > 0) {
    lines.push(``);
    lines.push(`Subtotal (ex. GST): ${fmtAud(exGst)}`);
    lines.push(`GST (10%): ${fmtAud(gst)}`);
    lines.push(`Total (incl. GST): ${fmtAud(totalIncl)}`);
  }

  lines.push(``);
  lines.push(`Booking Deposit: A$110.00 ($100 + 10% GST) to confirm booking.`);

  if (params.approvalUrl) {
    lines.push(``);
    lines.push(`Proceed & Pay Deposit:`);
    lines.push(params.approvalUrl);
  } else if (params.email) {
    lines.push(`Full Quote PDF sent to ${params.email}.`);
  }

  lines.push(``);
  lines.push(`— Squeaky Kleaners Pty Ltd | 02 9070 3139`);

  return lines.join("\n");
}

/**
 * 3. Lead Follow-Up SMS (2-day follow-up for open leads)
 */
export function buildLeadFollowUpSms(params: {
  customerName: string;
  serviceType: string;
}): string {
  return [
    `Hi ${firstName(params.customerName)},`,
    ``,
    `Just following up on your ${params.serviceType || "cleaning"} quote with Squeaky Kleaners!`,
    ``,
    `Have any questions or want to lock in your preferred date? Simply reply here or call 02 9070 3139.`,
    `— Squeaky Kleaners Pty Ltd`,
  ].join("\n");
}

/**
 * 4. Job Completed — Thank You for Service + Internal Feedback Link SMS
 * (Never sends Google directly; Google link is only sent after staff approves the internal review!)
 */
export function buildJobCompletedThankYouSms(params: {
  customerName: string;
  serviceType: string;
  reviewUrl?: string | null;
}): string {
  const link = (params.reviewUrl || "").trim();
  return [
    `Hi ${firstName(params.customerName)},`,
    ``,
    `Thank you for choosing Squeaky Kleaners for your ${params.serviceType || "cleaning service"}! We hope everything looks spotless.`,
    ...(link
      ? [
          ``,
          `Could you spare 30 seconds to share your feedback with our team?`,
          link,
        ]
      : []),
    ``,
    `— Squeaky Kleaners Pty Ltd`,
  ].join("\n");
}

/**
 * 5. Approved Review — Send Google Review Link SMS (only sent after staff approves!)
 */
export function buildApprovedGoogleReviewSms(params: {
  customerName: string;
  serviceType: string;
  googleReviewUrl?: string | null;
}): string {
  const link = (params.googleReviewUrl || "").trim() || GOOGLE_REVIEW_LINK;
  return [
    `Hi ${firstName(params.customerName)},`,
    ``,
    `Thank you so much for your wonderful feedback on your ${params.serviceType || "cleaning service"}!`,
    ``,
    `If you have 30 seconds, we'd truly appreciate it if you could share your review on Google:`,
    link,
    ``,
    `— Squeaky Kleaners Pty Ltd`,
  ].join("\n");
}

/**
 * Dispatches (or queues when SMS API key is not yet connected) an automated customer SMS.
 * Once the live SMS API credentials are added in Cloudflare Secrets, all 4 triggers
 * automatically start sending live SMS with zero further code changes.
 */
async function dispatchAutomatedSms(
  db: Database,
  params: {
    phone?: string | null;
    eventType:
      | "LEAD_THANK_YOU_SMS"
      | "QUOTE_SENT_SMS"
      | "LEAD_FOLLOW_UP_SMS"
      | "JOB_COMPLETED_THANK_YOU_SMS";
    title: string;
    message: string;
    entityType: "LEAD" | "JOB";
    entityId: string;
  }
): Promise<boolean> {
  const normalized = normalizeDialablePhone(params.phone || "");
  if (!normalized || normalized.replace(/\D/g, "").length < 8) {
    return false;
  }

  try {
    await sendNotification(db, {
      channel: "SMS",
      recipientContact: normalized,
      eventType: params.eventType,
      title: params.title,
      message: params.message,
      entityType: params.entityType,
      entityId: params.entityId,
    });
    return true;
  } catch {
    // Non-fatal: never block lead/quote/job flows if SMS gateway is unavailable
    return false;
  }
}

export async function sendLeadThankYouSms(
  db: Database,
  params: {
    leadId: string;
    customerName: string;
    phone?: string | null;
    serviceType: string;
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "LEAD_THANK_YOU_SMS",
    title: `Thank-You SMS — ${params.customerName} (${params.leadId})`,
    message: buildLeadThankYouSms({
      customerName: params.customerName,
      serviceType: params.serviceType,
    }),
    entityType: "LEAD",
    entityId: params.leadId,
  });
}

export async function sendQuoteSentSms(
  db: Database,
  params: {
    leadId: string;
    customerName: string;
    phone?: string | null;
    email?: string | null;
    serviceType: string;
    serviceAddress?: string | null;
    preferredDate?: string | null;
    notes?: string | null;
    totalInclGst: number;
    approvalUrl?: string | null;
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "QUOTE_SENT_SMS",
    title: `Quote Sent SMS — ${params.customerName} (${params.leadId})`,
    message: buildQuoteSentSms({
      leadId: params.leadId,
      customerName: params.customerName,
      serviceType: params.serviceType,
      serviceAddress: params.serviceAddress,
      preferredDate: params.preferredDate,
      notes: params.notes,
      totalInclGst: params.totalInclGst,
      email: params.email,
      approvalUrl: params.approvalUrl,
    }),
    entityType: "LEAD",
    entityId: params.leadId,
  });
}

export async function sendLeadFollowUpSms(
  db: Database,
  params: {
    leadId: string;
    customerName: string;
    phone?: string | null;
    serviceType: string;
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "LEAD_FOLLOW_UP_SMS",
    title: `Follow-Up SMS — ${params.customerName} (${params.leadId})`,
    message: buildLeadFollowUpSms({
      customerName: params.customerName,
      serviceType: params.serviceType,
    }),
    entityType: "LEAD",
    entityId: params.leadId,
  });
}

export async function sendJobCompletedThankYouSms(
  db: Database,
  params: {
    jobId: string;
    customerName: string;
    phone?: string | null;
    serviceType: string;
    reviewUrl?: string | null;
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "JOB_COMPLETED_THANK_YOU_SMS",
    title: `Service Feedback SMS — ${params.customerName} (${params.jobId})`,
    message: buildJobCompletedThankYouSms({
      customerName: params.customerName,
      serviceType: params.serviceType,
      reviewUrl: params.reviewUrl,
    }),
    entityType: "JOB",
    entityId: params.jobId,
  });
}
