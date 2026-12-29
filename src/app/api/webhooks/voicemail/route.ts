import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  groupPermissions,
  leadActivities,
  leads,
  notifications,
  userGroups,
  users,
  voicemails,
} from "@/db/schema";

function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `${prefix}-${rand}`;
}

function lastNineDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

function extractPhoneFromText(text: string): string {
  const match = text.match(
    /(?:\+?61[\s-]?\d[\s-]?\d{4}[\s-]?\d{4}|\+?61[\s-]?4\d{2}[\s-]?\d{3}[\s-]?\d{3}|0[23478][\s-]?\d{4}[\s-]?\d{4}|04\d{2}[\s-]?\d{3}[\s-]?\d{3}|\+?\d{9,14})/
  );
  return match ? match[0].trim() : "";
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Squeaky Kleaners CRM — Automatic Voicemail Email Webhook",
    method: "POST (JSON with audioBase64 or multipart/form-data)",
  });
}

/**
 * Automatic Voicemail-to-CRM Inbound Webhook
 * Called by the Cloudflare Email Worker on `voicemail@squeakycrm.com` (or Zapier/Make)
 * whenever Techom Systems emails a voicemail .wav/.mp3 attachment.
 *
 * Auth: X-Webhook-Secret or Authorization: Bearer <CRM_WEBHOOK_SECRET>
 */
export async function POST(request: Request) {
  const configuredSecret = (
    process.env.CRM_WEBHOOK_SECRET ||
    process.env.PAYMENT_WEBHOOK_SECRET ||
    ""
  ).trim();

  if (configuredSecret) {
    const headerSecret = (request.headers.get("x-webhook-secret") || "").trim();
    const authHeader = (request.headers.get("authorization") || "").trim();
    const querySecret = (
      new URL(request.url).searchParams.get("secret") || ""
    ).trim();
    const valid =
      headerSecret === configuredSecret ||
      authHeader === `Bearer ${configuredSecret}` ||
      querySecret === configuredSecret;
    if (!valid) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRM_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }

  const { env } = await getCloudflareContext({ async: true });
  if (!env?.PHOTOS) {
    return NextResponse.json(
      { error: "Cloudflare R2 storage bucket is not configured." },
      { status: 503 }
    );
  }

  const contentTypeHeader = (request.headers.get("content-type") || "").toLowerCase();

  let subject = "";
  let bodyText = "";
  let fromEmail = "";
  let callerName = "";
  let callerPhone = "";
  let filename = "voicemail.wav";
  let audioContentType = "audio/wav";
  let audioBytes: Uint8Array | null = null;

  try {
    if (contentTypeHeader.includes("multipart/form-data")) {
      const fd = await request.formData();
      subject = String(fd.get("subject") || "").trim();
      bodyText = String(fd.get("text") || fd.get("notes") || "").trim();
      fromEmail = String(fd.get("from") || "").trim();
      callerName = String(fd.get("callerName") || "").trim();
      callerPhone = String(fd.get("callerPhone") || "").trim();
      const file = fd.get("file");
      if (file instanceof File && file.size > 0) {
        filename = file.name || "voicemail.wav";
        audioContentType = file.type || (filename.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/wav");
        audioBytes = new Uint8Array(await file.arrayBuffer());
      }
    } else {
      const body = (await request.json()) as {
        subject?: string;
        text?: string;
        notes?: string;
        from?: string;
        callerName?: string;
        callerPhone?: string;
        filename?: string;
        contentType?: string;
        audioBase64?: string;
      };
      subject = String(body.subject || "").trim();
      bodyText = String(body.text || body.notes || "").trim();
      fromEmail = String(body.from || "").trim();
      callerName = String(body.callerName || "").trim();
      callerPhone = String(body.callerPhone || "").trim();
      filename = String(body.filename || "voicemail.wav").trim();
      audioContentType = String(
        body.contentType ||
          (filename.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/wav")
      ).trim();
      if (body.audioBase64) {
        const cleanB64 = body.audioBase64.replace(/\s+/g, "");
        audioBytes = new Uint8Array(Buffer.from(cleanB64, "base64"));
      }
    }
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (!audioBytes || audioBytes.byteLength === 0) {
    return NextResponse.json(
      { error: "No voicemail audio attachment found in payload." },
      { status: 400 }
    );
  }
  if (audioBytes.byteLength > 20 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Voicemail audio exceeds 20 MB limit." },
      { status: 413 }
    );
  }

  const combinedText = `${subject} ${bodyText}`;
  if (!callerPhone) {
    callerPhone = extractPhoneFromText(combinedText) || "Unknown";
  }
  if (!callerName) {
    callerName =
      callerPhone !== "Unknown"
        ? `Voicemail (${callerPhone})`
        : subject.slice(0, 60) || "Incoming Voicemail";
  }

  const ext = filename.toLowerCase().endsWith(".mp3")
    ? "mp3"
    : filename.toLowerCase().endsWith(".m4a")
      ? "m4a"
      : filename.toLowerCase().endsWith(".ogg")
        ? "ogg"
        : "wav";

  const db = await getDb();
  await ensureSeeded(db);
  const now = new Date().toISOString();

  // Match Lead by phone number
  let matchedLead: { id: string; customerName: string; phone: string } | null = null;
  const targetDigits = lastNineDigits(callerPhone);
  if (targetDigits.length >= 8) {
    const recentLeads = await db
      .select({ id: leads.id, customerName: leads.customerName, phone: leads.phone })
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(500);
    matchedLead =
      recentLeads.find((l) => lastNineDigits(l.phone || "") === targetDigits) ||
      null;
  }

  if (matchedLead && callerName.startsWith("Voicemail")) {
    callerName = matchedLead.customerName;
  }

  // Pick roles granted `ringotel:call_alerts` (Developer, Owner, Sales Rep)
  const allowedGroupRows = await db
    .select({ groupId: groupPermissions.groupId })
    .from(groupPermissions)
    .where(eq(groupPermissions.permission, "ringotel:call_alerts"));
  const allowedGroupIds =
    allowedGroupRows.length > 0
      ? Array.from(new Set(allowedGroupRows.map((g) => g.groupId)))
      : ["DEVELOPER", "OWNER", "SALES_REP"];

  const [allStaff, staffGroups] = await Promise.all([
    db
      .select({ id: users.id, email: users.email, isActive: users.isActive })
      .from(users),
    db
      .select({ userId: userGroups.userId, groupId: userGroups.groupId })
      .from(userGroups)
      .where(inArray(userGroups.groupId, allowedGroupIds)),
  ]);

  const activeStaffMap = new Map(
    allStaff.filter((u) => u.isActive).map((u) => [u.id, u])
  );
  const notifyUserIds = new Set<string>();
  for (const sg of staffGroups) {
    if (activeStaffMap.has(sg.userId)) notifyUserIds.add(sg.userId);
  }
  const actorId = Array.from(notifyUserIds)[0] || allStaff[0]?.id;
  if (!actorId) {
    return NextResponse.json(
      { error: "No active CRM user found to attribute voicemail." },
      { status: 500 }
    );
  }

  const vmId = makeId("VM");
  const r2Key = `voicemails/${vmId}.${ext}`;

  await env.PHOTOS.put(r2Key, audioBytes, {
    httpMetadata: { contentType: audioContentType },
  });

  const notesText = [
    subject ? `Subject: ${subject}` : "",
    fromEmail ? `From Email: ${fromEmail}` : "",
    bodyText ? bodyText.slice(0, 600) : "",
  ]
    .filter(Boolean)
    .join(" | ");

  await db.insert(voicemails).values({
    id: vmId,
    leadId: matchedLead?.id || null,
    source: "VOICEMAIL_EMAIL",
    techomCallUuid: null,
    callerName,
    callerPhone,
    r2Key,
    contentType: audioContentType,
    sizeBytes: audioBytes.byteLength,
    durationSeconds: null,
    notes: notesText || "Auto-imported from voicemail@squeakycrm.com",
    uploadedById: actorId,
    createdAt: now,
  });

  // Log activity on matched Lead if found
  if (matchedLead) {
    await db.insert(leadActivities).values({
      id: makeId("ACT"),
      leadId: matchedLead.id,
      authorId: actorId,
      type: "CALL",
      summary: `[Auto Voicemail ${vmId}] Received voicemail from ${callerPhone}. Open Operations → Calls to listen.`,
      shiftLabel: "Voicemail",
      createdAt: now,
    });
  }

  // Notify Sales Rep, Owner & Developer
  for (const uid of notifyUserIds) {
    const u = activeStaffMap.get(uid);
    if (!u) continue;
    await db.insert(notifications).values({
      id: makeId("NTF"),
      channel: "IN_APP",
      recipientUserId: uid,
      recipientContact: u.email,
      eventType: "VOICEMAIL_RECEIVED",
      title: `New Voicemail: ${callerName} (${callerPhone})`,
      message: `${subject || "New voicemail saved to CRM"}. Open Operations → Calls to listen.${matchedLead ? ` Linked to Lead ${matchedLead.id}.` : ""}`,
      entityType: matchedLead ? "LEAD" : "CALL_ALERT",
      entityId: matchedLead ? matchedLead.id : null,
      status: "SENT",
      providerResponse: "Cloudflare Email Routing",
      createdAt: now,
    });
  }

  return NextResponse.json({
    ok: true,
    voicemailId: vmId,
    matchedLeadId: matchedLead?.id || null,
    notifiedUsers: notifyUserIds.size,
  });
}
