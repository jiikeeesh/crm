import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { leads, voicemails } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getTechomApiConfig } from "@/lib/techom-calling";

function makeVmId(): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `VM-${rand}`;
}

function lastNineDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-9) : digits;
}

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/ogg",
  "audio/webm",
  "audio/aac",
]);

function canAccessVoicemails(
  user: Awaited<ReturnType<typeof getCurrentUser>>
): boolean {
  if (!user) return false;
  return (
    hasPermission(user, "ringotel:call_alerts") ||
    hasPermission(user, "ringotel:access")
  );
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessVoicemails(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const rows = await db
    .select()
    .from(voicemails)
    .orderBy(desc(voicemails.createdAt))
    .limit(100);

  return NextResponse.json({ ok: true, voicemails: rows });
}

/**
 * Stores a voicemail or archived Techom call recording permanently in Cloudflare R2 + D1.
 * Supports:
 * - multipart/form-data (audio file upload: .wav, .mp3, .m4a, .ogg, .webm)
 * - application/json ({ action: "save_from_techom", uuid, callerName, callerPhone, durationSeconds, notes })
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessVoicemails(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { env } = await getCloudflareContext({ async: true });
  if (!env?.PHOTOS) {
    return NextResponse.json(
      { error: "Cloudflare R2 storage bucket is not configured." },
      { status: 503 }
    );
  }

  const db = await getDb();
  const contentTypeHeader = (request.headers.get("content-type") || "").toLowerCase();

  let callerName = "Caller";
  let callerPhone = "";
  let notes: string | null = null;
  let explicitLeadId: string | null = null;
  let source: "UPLOAD" | "TECHOM_RECORDING" = "UPLOAD";
  let techomCallUuid: string | null = null;
  let durationSeconds: number | null = null;
  let audioBytes: ArrayBuffer;
  let audioContentType = "audio/mpeg";
  let ext = "mp3";

  if (contentTypeHeader.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      uuid?: string;
      callerName?: string;
      callerPhone?: string;
      durationSeconds?: number | string;
      notes?: string;
      leadId?: string;
    };

    if (body.action !== "save_from_techom" || !body.uuid) {
      return NextResponse.json(
        { error: "Valid action and Techom call uuid are required." },
        { status: 400 }
      );
    }

    const { apiKey, baseUrl, configured } = getTechomApiConfig();
    if (!configured) {
      return NextResponse.json(
        { error: "TECHOM_CALLING_API_KEY is not configured." },
        { status: 503 }
      );
    }

    const step1 = await fetch(
      `${baseUrl}/recording?uuid=${encodeURIComponent(body.uuid)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        redirect: "manual",
        cache: "no-store",
      }
    );
    const loc = step1.headers.get("location");
    const mediaRes =
      step1.status >= 300 && step1.status < 400 && loc
        ? await fetch(loc, { cache: "no-store" })
        : step1;

    if (!mediaRes.ok) {
      return NextResponse.json(
        {
          error:
            mediaRes.status === 404
              ? "Recording file is not yet available in Techom storage for this call."
              : `Could not fetch recording from Techom (HTTP ${mediaRes.status}).`,
        },
        { status: mediaRes.status }
      );
    }

    audioBytes = await mediaRes.arrayBuffer();
    audioContentType =
      mediaRes.headers.get("content-type") ||
      (loc?.includes(".wav") ? "audio/wav" : "audio/mpeg");
    ext = audioContentType.includes("wav") ? "wav" : "mp3";
    source = "TECHOM_RECORDING";
    techomCallUuid = body.uuid.trim();
    callerName = (body.callerName || body.callerPhone || "Techom Call").trim();
    callerPhone = (body.callerPhone || "").trim();
    notes = (body.notes || "").trim() || null;
    explicitLeadId = (body.leadId || "").trim() || null;
    const dur = Number(body.durationSeconds);
    durationSeconds = Number.isFinite(dur) && dur > 0 ? Math.round(dur) : null;
  } else {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Please choose an audio file (.wav, .mp3, .m4a, .ogg)." },
        { status: 400 }
      );
    }
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Audio file must be 20 MB or smaller." },
        { status: 413 }
      );
    }

    const fileName = file.name.toLowerCase();
    const guessedExt = fileName.endsWith(".wav")
      ? "wav"
      : fileName.endsWith(".m4a")
        ? "m4a"
        : fileName.endsWith(".ogg")
          ? "ogg"
          : fileName.endsWith(".webm")
            ? "webm"
            : "mp3";

    const rawType = (file.type || "").toLowerCase();
    if (
      rawType &&
      !ALLOWED_AUDIO_TYPES.has(rawType) &&
      !fileName.match(/\.(mp3|wav|m4a|ogg|webm|aac)$/)
    ) {
      return NextResponse.json(
        { error: "Unsupported file format. Please upload .wav, .mp3, .m4a, or .ogg." },
        { status: 400 }
      );
    }

    audioBytes = await file.arrayBuffer();
    audioContentType =
      rawType || (guessedExt === "wav" ? "audio/wav" : "audio/mpeg");
    ext = guessedExt;
    callerName = String(formData.get("callerName") || "").trim() || "Voicemail Caller";
    callerPhone = String(formData.get("callerPhone") || "").trim() || "Unknown";
    notes = String(formData.get("notes") || "").trim() || null;
    explicitLeadId = String(formData.get("leadId") || "").trim() || null;
  }

  // Auto-match Lead by phone number if no leadId explicitly supplied
  let matchedLeadId = explicitLeadId;
  if (!matchedLeadId && callerPhone) {
    const targetDigits = lastNineDigits(callerPhone);
    if (targetDigits.length >= 8) {
      const recentLeads = await db
        .select({ id: leads.id, phone: leads.phone })
        .from(leads)
        .orderBy(desc(leads.createdAt))
        .limit(400);
      const found = recentLeads.find(
        (l) => lastNineDigits(l.phone || "") === targetDigits
      );
      if (found) matchedLeadId = found.id;
    }
  }

  const id = makeVmId();
  const r2Key = `voicemails/${id}.${ext}`;
  const now = new Date().toISOString();

  await env.PHOTOS.put(r2Key, audioBytes, {
    httpMetadata: { contentType: audioContentType },
  });

  const record = {
    id,
    leadId: matchedLeadId,
    source,
    techomCallUuid,
    callerName,
    callerPhone,
    r2Key,
    contentType: audioContentType,
    sizeBytes: audioBytes.byteLength,
    durationSeconds,
    notes,
    uploadedById: user.id,
    createdAt: now,
  };

  await db.insert(voicemails).values(record);

  return NextResponse.json({ ok: true, voicemail: record });
}
