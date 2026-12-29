import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { integrationSettings, notifications, userGroups, users } from "@/db/schema";
import {
  buildStaffTaskAssignedEmail,
  isTitanSmtpConfigured,
  sendTitanEmail,
  type TitanEmailAttachment,
  type TitanSenderProfile,
} from "@/lib/titan-smtp";
import { isTechomSmsConfigured, sendTechomSms } from "@/lib/techom-sms";

const EMPLOYEE_NOREPLY_EVENTS = new Set([
  "USER_TEMP_PASSWORD",
  "USER_PASSWORD_RESET",
  "CONTRACT_SENT",
  "CONTRACT_RESENT",
  "CONTRACT_SIGNED_COPY",
  "STAFF_BROADCAST_EMAIL",
  "STAFF_TASK_ASSIGNED_EMAIL",
]);

function resolveEmailSenderProfile(params: {
  senderProfile?: TitanSenderProfile;
  eventType: string;
  recipientUserId?: string | null;
  entityType?: string;
}): TitanSenderProfile {
  if (params.senderProfile) return params.senderProfile;
  if (
    EMPLOYEE_NOREPLY_EVENTS.has(params.eventType) ||
    Boolean(params.recipientUserId) ||
    params.entityType === "USER" ||
    params.entityType === "CONTRACT"
  ) {
    return "NOREPLY";
  }
  return "SALES";
}

export type NotificationChannel =
  | "IN_APP"
  | "SMS"
  | "WHATSAPP"
  | "EMAIL"
  | "WEBHOOK";

export async function sendNotification(
  db: Database,
  params: {
    channel?: NotificationChannel;
    recipientUserId?: string | null;
    recipientContact?: string | null;
    eventType: string;
    title: string;
    message: string;
    html?: string;
    entityType?: string;
    entityId?: string;
    senderProfile?: TitanSenderProfile;
    attachments?: TitanEmailAttachment[];
  }
): Promise<string> {
  const id = await nextRecordId(db, "NOTIFICATION");
  const channel = params.channel ?? "IN_APP";
  const now = new Date().toISOString();

  // Load admin-configured messaging settings
  const cfg = (
    await db
      .select()
      .from(integrationSettings)
      .where(eq(integrationSettings.id, "DEFAULT"))
      .limit(1)
  )[0];

  let status: "SENT" | "QUEUED" | "FAILED" = "SENT";
  let providerResponse: string | null = null;

  const isBookingEvent = params.eventType === "BOOKING_CONFIRMED";
  const isCleanerEvent = params.eventType === "CLEANER_JOB_OFFER";

  if (channel !== "IN_APP") {
    if (isBookingEvent && cfg && !cfg.notifyCustomerBooking) {
      status = "QUEUED";
      providerResponse = "Customer booking outbound notifications paused in Admin → Integrations";
    } else if (isCleanerEvent && cfg && !cfg.notifyCleanerDispatch) {
      status = "QUEUED";
      providerResponse = "Cleaner dispatch outbound notifications paused in Admin → Integrations";
    } else {
      const provider = cfg?.messagingProvider || "NONE";
      const webhookUrl =
        cfg?.messagingWebhookUrl || process.env.NOTIFICATION_WEBHOOK_URL;
      const fromId = cfg?.messagingFrom || process.env.TWILIO_FROM_NUMBER;

      if (
        channel === "SMS" &&
        isTechomSmsConfigured() &&
        params.recipientContact
      ) {
        const smsRes = await sendTechomSms({
          destination: params.recipientContact,
          message: params.message,
        });
        status = smsRes.ok ? "SENT" : "FAILED";
        providerResponse = `Techom SMS (${smsRes.sender} -> ${smsRes.destination}) HTTP ${smsRes.httpStatus}: ${smsRes.responseText}`;
      } else if (
        (provider === "WEBHOOK" || (!cfg && webhookUrl)) &&
        webhookUrl
      ) {
        try {
          const res = await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id,
              channel,
              recipientContact: params.recipientContact,
              eventType: params.eventType,
              title: params.title,
              message: params.message,
              entityType: params.entityType,
              entityId: params.entityId,
              createdAt: now,
            }),
          });
          status = res.ok ? "SENT" : "FAILED";
          providerResponse = `Webhook HTTP ${res.status}`;
        } catch (err) {
          status = "FAILED";
          providerResponse = err instanceof Error ? err.message : "Webhook error";
        }
      } else if (
        provider === "WHATSAPP_CLOUD" &&
        process.env.WHATSAPP_ACCESS_TOKEN &&
        fromId &&
        params.recipientContact
      ) {
        try {
          const cleanPhone = params.recipientContact.replace(/[^0-9]/g, "");
          const res = await fetch(
            `https://graph.facebook.com/v21.0/${fromId}/messages`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                to: cleanPhone,
                type: "text",
                text: { body: `${params.title}\n${params.message}` },
              }),
            }
          );
          status = res.ok ? "SENT" : "FAILED";
          providerResponse = `WhatsApp Cloud HTTP ${res.status}`;
        } catch (err) {
          status = "FAILED";
          providerResponse =
            err instanceof Error ? err.message : "WhatsApp Cloud error";
        }
      } else if (
        (provider === "TWILIO" || channel === "SMS" || channel === "WHATSAPP") &&
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        fromId &&
        params.recipientContact
      ) {
        try {
          const sid = process.env.TWILIO_ACCOUNT_SID;
          const auth = btoa(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`);
          const to =
            channel === "WHATSAPP"
              ? `whatsapp:${params.recipientContact}`
              : params.recipientContact;
          const from =
            channel === "WHATSAPP" ? `whatsapp:${fromId}` : fromId;

          const body = new URLSearchParams({
            To: to,
            From: from,
            Body: `${params.title}\n${params.message}`,
          });
          const res = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
            {
              method: "POST",
              headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: body.toString(),
            }
          );
          status = res.ok ? "SENT" : "FAILED";
          providerResponse = `Twilio HTTP ${res.status}`;
        } catch (err) {
          status = "FAILED";
          providerResponse = err instanceof Error ? err.message : "Twilio error";
        }
      } else if (
        channel === "EMAIL" &&
        params.recipientContact &&
        isTitanSmtpConfigured(resolveEmailSenderProfile(params))
      ) {
        const senderProfile = resolveEmailSenderProfile(params);
        const smtpRes = await sendTitanEmail({
          to: params.recipientContact,
          subject: params.title,
          text: params.message,
          html: params.html,
          senderProfile,
          attachments: params.attachments,
        });
        status = smtpRes.ok ? "SENT" : "FAILED";
        providerResponse = smtpRes.response;
      } else if (
        channel === "EMAIL" &&
        process.env.RESEND_API_KEY &&
        params.recipientContact
      ) {
        try {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from:
                process.env.EMAIL_FROM ||
                "Squeaky Kleaners CRM <onboarding@resend.dev>",
              to: [params.recipientContact],
              subject: params.title,
              text: params.message,
            }),
          });
          status = res.ok ? "SENT" : "FAILED";
          providerResponse = `Resend HTTP ${res.status}`;
        } catch (err) {
          status = "FAILED";
          providerResponse = err instanceof Error ? err.message : "Resend error";
        }
      } else {
        status = "QUEUED";
        providerResponse = `Queued (${provider}) — add provider secret in Cloudflare Workers to send live`;
      }
    }
  }

  await db.insert(notifications).values({
    id,
    channel,
    recipientUserId: params.recipientUserId ?? null,
    recipientContact: params.recipientContact ?? null,
    eventType: params.eventType,
    title: params.title,
    message: params.message,
    entityType: params.entityType ?? null,
    entityId: params.entityId ?? null,
    status,
    providerResponse,
    createdAt: now,
  });

  return id;
}

export async function notifyManagersAndOwners(
  db: Database,
  params: {
    eventType: string;
    title: string;
    message: string;
    html?: string;
    entityType?: string;
    entityId?: string;
    excludeUserId?: string;
  }
): Promise<void> {
  const { excludeUserId, ...notifParams } = params;
  const rows = await db
    .select({ userId: userGroups.userId })
    .from(userGroups)
    .where(inArray(userGroups.groupId, ["OWNER", "MANAGER"]));

  const uniqueUserIds = Array.from(new Set(rows.map((r) => r.userId))).filter(
    (uid) => uid !== excludeUserId
  );
  for (const uid of uniqueUserIds) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: uid,
      ...notifParams,
    });
  }
}

export async function sendStaffTaskAssignedEmail(
  db: Database,
  params: {
    recipientUserId?: string | null;
    recipientEmail?: string | null;
    recipientName?: string | null;
    taskType: string;
    taskTitle: string;
    taskRef: string;
    summary: string;
    scheduleOrDue?: string | null;
    assignedBy: string;
    directPath: string;
    ctaLabel?: string;
    entityType: string;
    entityId: string;
  }
): Promise<void> {
  try {
    let email = (params.recipientEmail || "").trim();
    let name = (params.recipientName || "").trim();

    if ((!email || !name) && params.recipientUserId) {
      const userRow = (
        await db
          .select({ name: users.name, email: users.email, isActive: users.isActive })
          .from(users)
          .where(eq(users.id, params.recipientUserId))
          .limit(1)
      )[0];
      if (!userRow || !userRow.isActive) return;
      if (!email) email = (userRow.email || "").trim();
      if (!name) name = userRow.name;
    }

    if (!email || !email.includes("@")) return;

    const baseAppUrl = (
      process.env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com"
    ).replace(/\/$/, "");
    const cleanPath = params.directPath.startsWith("/")
      ? params.directPath
      : `/${params.directPath}`;
    const directUrl = `${baseAppUrl}${cleanPath}`;

    const content = buildStaffTaskAssignedEmail({
      recipientName: name || "Team Member",
      taskType: params.taskType,
      taskTitle: params.taskTitle,
      taskRef: params.taskRef,
      summary: params.summary,
      scheduleOrDue: params.scheduleOrDue,
      assignedBy: params.assignedBy,
      directUrl,
      ctaLabel: params.ctaLabel,
    });

    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: email,
      eventType: "STAFF_TASK_ASSIGNED_EMAIL",
      title: content.subject,
      message: content.text,
      html: content.html,
      entityType: params.entityType,
      entityId: params.entityId,
      senderProfile: "NOREPLY",
    });
  } catch {
    // Non-fatal: never block core CRM actions if outbound email transiently fails
  }
}
