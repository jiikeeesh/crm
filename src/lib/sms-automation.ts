import type { Database } from "@/db";
import { sendNotification } from "@/lib/notifications";
import { normalizeDialablePhone } from "@/lib/ringotel";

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
  return `Hi ${firstName(params.customerName)}, thank you for contacting Squeaky Kleaners! We have received your enquiry for ${params.serviceType || "cleaning services"} and our Sydney team will be in touch shortly. Need us sooner? Call 02 9070 3139.`;
}

/**
 * 2. Quote Emailed — "We Sent Your Quote to Your Email" SMS
 */
export function buildQuoteSentSms(params: {
  customerName: string;
  serviceType: string;
  totalInclGst: number;
  email?: string | null;
}): string {
  const emailHint = params.email ? ` (${params.email})` : "";
  const totalPart =
    params.totalInclGst > 0
      ? ` for ${fmtAud(params.totalInclGst)} incl. GST`
      : "";
  return `Hi ${firstName(params.customerName)}, we have just sent your Squeaky Kleaners quote for ${params.serviceType || "your cleaning service"}${totalPart} to your email${emailHint}. Please check your inbox or spam folder and click "Proceed Further" to lock in your booking! — Squeaky Kleaners (02 9070 3139)`;
}

/**
 * 3. Lead Follow-Up SMS (2-day follow-up for open leads)
 */
export function buildLeadFollowUpSms(params: {
  customerName: string;
  serviceType: string;
}): string {
  return `Hi ${firstName(params.customerName)}, just following up on your ${params.serviceType || "cleaning"} enquiry with Squeaky Kleaners! Let us know if you have any questions about your quote or preferred date — reply here or call 02 9070 3139.`;
}

/**
 * 4. Job Completed — Thank You for Service + Google Review SMS
 */
export function buildJobCompletedThankYouSms(params: {
  customerName: string;
  serviceType: string;
}): string {
  return `Hi ${firstName(params.customerName)}, thank you for choosing Squeaky Kleaners for your ${params.serviceType || "cleaning service"}! We hope everything looks spotless. If you have 30 seconds, we'd love a quick Google review: ${GOOGLE_REVIEW_LINK} — Squeaky Kleaners`;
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
    totalInclGst: number;
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "QUOTE_SENT_SMS",
    title: `Quote Sent SMS — ${params.customerName} (${params.leadId})`,
    message: buildQuoteSentSms({
      customerName: params.customerName,
      serviceType: params.serviceType,
      totalInclGst: params.totalInclGst,
      email: params.email,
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
  }
): Promise<boolean> {
  return dispatchAutomatedSms(db, {
    phone: params.phone,
    eventType: "JOB_COMPLETED_THANK_YOU_SMS",
    title: `Service Thank-You SMS — ${params.customerName} (${params.jobId})`,
    message: buildJobCompletedThankYouSms({
      customerName: params.customerName,
      serviceType: params.serviceType,
    }),
    entityType: "JOB",
    entityId: params.jobId,
  });
}
