import { inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { notifications, userGroups } from "@/db/schema";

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
    entityType?: string;
    entityId?: string;
  }
): Promise<string> {
  const id = await nextRecordId(db, "NOTIFICATION");
  const channel = params.channel ?? "IN_APP";
  const now = new Date().toISOString();

  let status: "SENT" | "QUEUED" | "FAILED" = "SENT";
  let providerResponse: string | null = null;

  // Optional outbound webhook (Zapier / Make / n8n / custom WhatsApp bridge)
  const webhookUrl = process.env.NOTIFICATION_WEBHOOK_URL;
  if (channel !== "IN_APP" && webhookUrl) {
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
            process.env.EMAIL_FROM || "Squeakykleaners CRM <onboarding@resend.dev>",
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
  } else if (
    (channel === "SMS" || channel === "WHATSAPP") &&
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER &&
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
        channel === "WHATSAPP"
          ? `whatsapp:${process.env.TWILIO_FROM_NUMBER}`
          : process.env.TWILIO_FROM_NUMBER;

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
  } else if (channel !== "IN_APP") {
    status = "QUEUED";
    providerResponse =
      "Queued in-app (set NOTIFICATION_WEBHOOK_URL, RESEND_API_KEY, or TWILIO_* env vars for live outbound delivery)";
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
    entityType?: string;
    entityId?: string;
  }
): Promise<void> {
  const rows = await db
    .select({ userId: userGroups.userId })
    .from(userGroups)
    .where(inArray(userGroups.groupId, ["OWNER", "MANAGER"]));

  const uniqueUserIds = Array.from(new Set(rows.map((r) => r.userId)));
  for (const uid of uniqueUserIds) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: uid,
      ...params,
    });
  }
}
