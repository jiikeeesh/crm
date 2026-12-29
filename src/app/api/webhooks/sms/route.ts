import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { leadActivities, leads, notifications, users } from "@/db/schema";
import { nextRecordId } from "@/db/ids";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";

function lastNineDigits(raw: string): string {
  const d = raw.replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-9) : d;
}

function pickStr(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
}

/**
 * GET health check so `sms.hosted-saas.com` can verify the Webhook URL when saved.
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Squeaky Kleaners CRM Inbound SMS Webhook",
    endpoint: "/api/webhooks/sms",
  });
}

/**
 * POST handler for inbound SMS replies from `https://sms.hosted-saas.com/`.
 * Matches the sender's phone number to a Lead in D1, saves the inbound message
 * into the Lead's SMS History + Activity Timeline, and notifies the Sales Rep / Admin.
 */
export async function POST(request: Request) {
  try {
    let payload: Record<string, unknown> = {};
    const ct = request.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const parsed = await request.json().catch(() => ({}));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } else {
      const fd = await request.formData().catch(() => null);
      if (fd) {
        for (const [k, v] of fd.entries()) {
          payload[k] = typeof v === "string" ? v : "";
        }
      }
    }

    const fromPhone = pickStr(
      payload,
      "source",
      "from",
      "sender",
      "originator",
      "phone",
      "msisdn"
    );
    const messageText = pickStr(
      payload,
      "message",
      "body",
      "text",
      "content",
      "sms"
    );

    if (!fromPhone && !messageText) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        reason: "Empty inbound SMS payload",
      });
    }

    const db = await getDb();
    await ensureSeeded(db);

    const digits = lastNineDigits(fromPhone);
    const allLeads = await db
      .select()
      .from(leads)
      .orderBy(desc(leads.createdAt));

    const matchedLead =
      digits.length >= 8
        ? allLeads.find((l) => lastNineDigits(l.phone || "") === digits)
        : undefined;

    const now = new Date().toISOString();
    const notifId = await nextRecordId(db, "NOTIFICATION");

    await db.insert(notifications).values({
      id: notifId,
      channel: "SMS",
      recipientUserId: matchedLead?.leadOwnerId || null,
      recipientContact: fromPhone || "Unknown",
      eventType: "INBOUND_SMS_REPLY",
      title: matchedLead
        ? `Inbound SMS from ${matchedLead.customerName} (${matchedLead.id})`
        : `Inbound SMS from ${fromPhone}`,
      message: messageText || "(Empty SMS)",
      entityType: matchedLead ? "LEAD" : "SMS",
      entityId: matchedLead?.id || notifId,
      status: "SENT",
      providerResponse: "Inbound SMS received via sms.hosted-saas.com webhook",
      createdAt: now,
    });

    if (matchedLead) {
      const fallbackAuthorId =
        matchedLead.leadOwnerId ||
        (await db.select({ id: users.id }).from(users).limit(1))[0]?.id;

      if (fallbackAuthorId) {
        const actId = await nextRecordId(db, "ACTIVITY");
        await db.insert(leadActivities).values({
          id: actId,
          leadId: matchedLead.id,
          authorId: fallbackAuthorId,
          type: "SMS",
          summary: `Inbound SMS from ${fromPhone}: ${messageText}`,
          shiftLabel: "Inbound SMS",
          createdAt: now,
        });
      }

      if (matchedLead.leadOwnerId) {
        await sendNotification(db, {
          channel: "IN_APP",
          recipientUserId: matchedLead.leadOwnerId,
          eventType: "INBOUND_SMS_REPLY",
          title: `SMS Reply from ${matchedLead.customerName} (${matchedLead.id})`,
          message: messageText.slice(0, 200),
          entityType: "LEAD",
          entityId: matchedLead.id,
        });
      }
    } else {
      await notifyManagersAndOwners(db, {
        eventType: "INBOUND_SMS_REPLY",
        title: `Inbound SMS from ${fromPhone}`,
        message: messageText.slice(0, 200),
        entityType: "SMS",
        entityId: notifId,
      });
    }

    return NextResponse.json({
      ok: true,
      id: notifId,
      matchedLeadId: matchedLead?.id || null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Inbound SMS webhook error",
      },
      { status: 500 }
    );
  }
}
