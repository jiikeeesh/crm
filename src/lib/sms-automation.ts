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
 * 1. Lead Created — Professional Enquiry Acknowledgement SMS
 * (Only sent when an automatic quotation SMS is NOT dispatched.)
 */
export function buildLeadThankYouSms(params: {
  customerName: string;
  serviceType: string;
}): string {
  return [
    `Dear ${firstName(params.customerName)},`,
    ``,
    `Thank you for contacting Squeaky Kleaners Pty Ltd. We have received your enquiry for ${params.serviceType || "cleaning services"}. Our Sydney team is reviewing your details and will respond shortly with your tailored quotation.`,
    ``,
    `For urgent enquiries, please call 02 9070 3139.`,
    `Kind regards,`,
    `Squeaky Kleaners Pty Ltd`,
  ].join("\n");
}

/**
 * 2. Quote Sent — Single Combined Professional Thank-You + Quotation SMS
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
  forceSandbox?: boolean;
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

  const sandboxPrefix = isSquareSandboxMode(params.forceSandbox) ? "[SANDBOX TEST]\n" : "";
  const lines: string[] = [
    `${sandboxPrefix}Dear ${firstName(params.customerName)},`,
    ``,
    `Thank you for enquiring with Squeaky Kleaners Pty Ltd. Please find your cleaning quotation below${params.leadId ? ` (Ref: ${params.leadId})` : ""}:`,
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
    lines.push(`Included Services (Excl. GST):`);
    for (const r of rows) {
      lines.push(
        `- ${r.qty !== "1" ? `${r.qty}x ` : ""}${r.title}: A$${r.unitExGst.toFixed(2)}`
      );
    }
  } else if (scope.items.length > 0) {
    lines.push(``);
    lines.push(`Included Services:`);
    for (const item of scope.items) {
      lines.push(`- ${item}`);
    }
  }

  if (totalIncl > 0) {
    lines.push(``);
    lines.push(`Subtotal (Excl. GST): ${fmtAud(exGst)}`);
    lines.push(`GST (10%): ${fmtAud(gst)}`);
    lines.push(`Total (Incl. GST): ${fmtAud(totalIncl)}`);
  }

  lines.push(``);
  lines.push(`Booking Deposit: A$110.00 ($100.00 + 10% GST) required to confirm your booking.`);

  if (params.approvalUrl) {
    lines.push(``);
    lines.push(`Review & Confirm Booking:`);
    lines.push(params.approvalUrl);
  } else if (params.email) {
    lines.push(`Your formal Quote PDF has been emailed to ${params.email}.`);
  }

  lines.push(``);
  lines.push(`Kind regards,`);
  lines.push(`Squeaky Kleaners Pty Ltd | 02 9070 3139`);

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
    `Dear ${firstName(params.customerName)},`,
    ``,
    `We are following up regarding your ${params.serviceType || "cleaning"} quotation with Squeaky Kleaners Pty Ltd.`,
    ``,
    `Should you have any questions or wish to confirm your preferred date, please reply to this message or call us on 02 9070 3139.`,
    ``,
    `Kind regards,`,
    `Squeaky Kleaners Pty Ltd`,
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
    `Dear ${firstName(params.customerName)},`,
    ``,
    `Thank you for choosing Squeaky Kleaners Pty Ltd for your ${params.serviceType || "cleaning service"}. We trust everything was completed to your satisfaction.`,
    ...(link
      ? [
          ``,
          `We would greatly appreciate your brief feedback via the link below:`,
          link,
        ]
      : []),
    ``,
    `Kind regards,`,
    `Squeaky Kleaners Pty Ltd`,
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
    `Dear ${firstName(params.customerName)},`,
    ``,
    `Thank you for sharing your positive feedback regarding your ${params.serviceType || "cleaning service"} with Squeaky Kleaners Pty Ltd.`,
    ``,
    `If convenient, we would sincerely appreciate it if you could share your experience on Google:`,
    link,
    ``,
    `Kind regards,`,
    `Squeaky Kleaners Pty Ltd`,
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
    forceSandbox?: boolean;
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
      forceSandbox: params.forceSandbox,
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
