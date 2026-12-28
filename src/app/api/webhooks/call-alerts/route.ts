import { NextResponse } from "next/server";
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
} from "@/db/schema";
import { logAudit } from "@/lib/audit";

function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `${prefix}-${rand}`;
}

type JsonRecord = Record<string, unknown>;

function asRecord(val: unknown): JsonRecord {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as JsonRecord)
    : {};
}

function pickString(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
    if (typeof c === "number" && Number.isFinite(c)) return String(c);
  }
  return "";
}

function lastNineDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return digits;
  return digits.slice(-9);
}

/**
 * Health check / URL verification handler (some webhook providers ping GET
 * when saving an alert address).
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Squeaky Kleaners CRM — Techom Call Alerts Webhook",
    method: "POST JSON",
  });
}

/**
 * Receives incoming Call Alerts & AI Call Analysis JSON from
 * https://calling.techomsystems.com.au/ ("Send alerts to a web address").
 *
 * - Matches caller/callee phone number against existing CRM Leads
 * - Logs the call & AI analysis directly onto the Lead timeline
 * - Notifies Sales, Manager, Owner & Developer staff in real time
 * - Records an immutable audit entry
 */
export async function POST(request: Request) {
  const configuredSecret = (process.env.CALL_ALERTS_WEBHOOK_SECRET || "").trim();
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
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (rawText.length > 256 * 1024) {
    return NextResponse.json(
      { error: "Payload too large (max 256 KB)." },
      { status: 413 }
    );
  }

  let body: JsonRecord = {};
  try {
    const parsed = rawText ? JSON.parse(rawText) : {};
    body = asRecord(parsed);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  // Extract flexible fields across Techom / Ringotel / Zapier-style alert payloads
  const ruleObj = asRecord(body.rule);
  const callObj = asRecord(body.call || body.data || body.event);
  const analysisObj = asRecord(
    body.analysis || callObj.analysis || body.ai_analysis || body.ai
  );

  const ruleName = pickString(
    ruleObj.name,
    ruleObj.title,
    body.ruleName,
    body.rule_name,
    body.alert_name,
    body.event_type,
    "Call Alert"
  );

  const callerNumber = pickString(
    callObj.from,
    callObj.caller,
    callObj.caller_number,
    callObj.callerNumber,
    callObj.from_number,
    body.from,
    body.caller,
    body.caller_number,
    body.phone,
    body.phone_number
  );

  const calleeNumber = pickString(
    callObj.to,
    callObj.callee,
    callObj.called_number,
    callObj.to_number,
    body.to,
    body.callee
  );

  const callerName = pickString(
    callObj.caller_name,
    callObj.callerName,
    callObj.contact_name,
    body.caller_name,
    body.callerName,
    body.customer_name
  );

  const direction = pickString(
    callObj.direction,
    body.direction,
    "CALL"
  ).toUpperCase();

  const duration = pickString(
    callObj.duration_formatted,
    callObj.duration,
    callObj.duration_seconds,
    body.duration
  );

  const status = pickString(
    callObj.status,
    callObj.disposition,
    callObj.outcome,
    body.status,
    body.outcome
  );

  const analysisSummary = pickString(
    analysisObj.summary,
    analysisObj.reason,
    analysisObj.notes,
    analysisObj.text,
    analysisObj.transcript_summary,
    body.summary,
    body.message,
    body.text
  );

  const sentiment = pickString(
    analysisObj.sentiment,
    analysisObj.score,
    body.sentiment
  );

  try {
    const db = await getDb();
    await ensureSeeded(db);
    const now = new Date().toISOString();

    // Try matching either caller or callee against existing CRM Leads
    const candidateDigits = [callerNumber, calleeNumber]
      .map(lastNineDigits)
      .filter((d) => d.length >= 8);

    const recentLeads = await db
      .select({
        id: leads.id,
        customerName: leads.customerName,
        phone: leads.phone,
        leadOwnerId: leads.leadOwnerId,
        serviceType: leads.serviceType,
      })
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(500);

    const matchedLead =
      candidateDigits.length > 0
        ? recentLeads.find((l) => {
            const leadDigits = lastNineDigits(l.phone || "");
            return leadDigits.length >= 8 && candidateDigits.includes(leadDigits);
          }) || null
        : null;

    // Dynamically find all roles granted `ringotel:call_alerts` in Approvals & Roles
    // (Defaults to DEVELOPER, OWNER, and SALES_REP)
    const allowedGroupRows = await db
      .select({ groupId: groupPermissions.groupId })
      .from(groupPermissions)
      .where(eq(groupPermissions.permission, "ringotel:call_alerts"));

    const allowedGroupIds =
      allowedGroupRows.length > 0
        ? Array.from(new Set(allowedGroupRows.map((g) => g.groupId)))
        : ["DEVELOPER", "OWNER", "SALES_REP"];

    // Pick a valid system/admin actor for lead_activities & audit_logs FK
    const [allStaff, staffGroups] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          isActive: users.isActive,
        })
        .from(users),
      db
        .select({
          userId: userGroups.userId,
          groupId: userGroups.groupId,
        })
        .from(userGroups)
        .where(inArray(userGroups.groupId, allowedGroupIds)),
    ]);

    const activeStaffMap = new Map(
      allStaff.filter((u) => u.isActive).map((u) => [u.id, u])
    );

    const notifyUserIds = new Set<string>();
    for (const sg of staffGroups) {
      if (activeStaffMap.has(sg.userId)) {
        notifyUserIds.add(sg.userId);
      }
    }

    const fallbackActorId =
      matchedLead?.leadOwnerId ||
      Array.from(notifyUserIds)[0] ||
      allStaff[0]?.id ||
      null;

    // Build clean human-readable summary
    const metaParts: string[] = [];
    if (direction && direction !== "CALL") metaParts.push(direction);
    if (status) metaParts.push(status);
    if (callerNumber) {
      metaParts.push(
        `From: ${callerName ? `${callerName} (${callerNumber})` : callerNumber}`
      );
    }
    if (calleeNumber) metaParts.push(`To: ${calleeNumber}`);
    if (duration) metaParts.push(`Duration: ${duration}`);
    if (sentiment) metaParts.push(`Sentiment: ${sentiment}`);

    const summaryText = [
      `[Techom Call Alert — ${ruleName}]`,
      metaParts.join(" | "),
      analysisSummary
        ? `Analysis: ${analysisSummary.slice(0, 500)}`
        : "Call alert received from calling.techomsystems.com.au.",
    ]
      .filter(Boolean)
      .join("\n");

    let activityId: string | null = null;
    if (matchedLead && fallbackActorId) {
      activityId = makeId("ACT");
      await db.insert(leadActivities).values({
        id: activityId,
        leadId: matchedLead.id,
        authorId: fallbackActorId,
        type: "CALL",
        summary: summaryText.slice(0, 1000),
        shiftLabel: "CALL_ALERT",
        createdAt: now,
      });
    }

    const notifTitle = matchedLead
      ? `Call Alert (${ruleName}): ${matchedLead.customerName}`
      : `Call Alert (${ruleName}): ${callerName || callerNumber || "Incoming Call"}`;

    const notifMessage = [
      metaParts.join(" • "),
      analysisSummary ? analysisSummary.slice(0, 320) : "",
      matchedLead ? `Linked to Lead ${matchedLead.id} (${matchedLead.serviceType}).` : "",
    ]
      .filter(Boolean)
      .join("\n");

    for (const uid of notifyUserIds) {
      const u = activeStaffMap.get(uid);
      if (!u) continue;
      await db.insert(notifications).values({
        id: makeId("NTF"),
        channel: "IN_APP",
        recipientUserId: uid,
        recipientContact: u.email,
        eventType: "CALL_ALERT",
        title: notifTitle.slice(0, 160),
        message: notifMessage.slice(0, 600),
        entityType: matchedLead ? "LEAD" : "CALL_ALERT",
        entityId: matchedLead ? matchedLead.id : null,
        status: "SENT",
        providerResponse: "Techom Call Alerts Webhook",
        createdAt: now,
      });
    }

    if (fallbackActorId) {
      await logAudit(db, {
        actorId: fallbackActorId,
        action: "CALL_ALERT_RECEIVED",
        entityType: matchedLead ? "LEAD" : "USER",
        entityId: matchedLead ? matchedLead.id : fallbackActorId,
        details: {
          ruleName,
          callerNumber,
          calleeNumber,
          direction,
          duration,
          status,
          sentiment,
          analysisSummary: analysisSummary.slice(0, 500),
          matchedLeadId: matchedLead?.id || null,
          activityId,
          notifiedUsers: notifyUserIds.size,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      matchedLeadId: matchedLead?.id || null,
      activityId,
      notifiedUsers: notifyUserIds.size,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process call alert webhook.",
      },
      { status: 500 }
    );
  }
}
