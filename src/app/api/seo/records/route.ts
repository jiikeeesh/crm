import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export interface SavedSeoRecord {
  id: string;
  recordType: "PAGE_AUDIT" | "GEMINI_ADVISOR";
  targetUrl: string;
  score: number | null;
  summary: string;
  payloadJson: string;
  createdByName: string;
  createdAt: string;
}

const RETENTION_DAYS = 7;
const RETENTION_MS = RETENTION_DAYS * 86_400_000;

async function ensureSeoRecordsTable(d1: D1Database) {
  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS seo_audit_records (
        id TEXT PRIMARY KEY,
        record_type TEXT NOT NULL,
        target_url TEXT NOT NULL,
        score INTEGER,
        summary TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_by_id TEXT NOT NULL,
        created_by_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );`
    )
    .run();
}

async function purgeExpiredSeoRecords(d1: D1Database) {
  const cutoffIso = new Date(Date.now() - RETENTION_MS).toISOString();
  await d1
    .prepare(`DELETE FROM seo_audit_records WHERE created_at < ?;`)
    .bind(cutoffIso)
    .run();
}

function canAccessSeo(user: Awaited<ReturnType<typeof getCurrentUser>>) {
  if (!user) return false;
  return (
    hasPermission(user, "seo:hub") ||
    hasPermission(user, "seo:search_console") ||
    hasPermission(user, "analytics:view") ||
    hasPermission(user, "admin:manage")
  );
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessSeo(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { env } = await getCloudflareContext({ async: true });
    await ensureSeoRecordsTable(env.DB);
    await purgeExpiredSeoRecords(env.DB);
    const { results } = await env.DB.prepare(
      `SELECT id, record_type, target_url, score, summary, payload_json, created_by_name, created_at
       FROM seo_audit_records
       WHERE created_by_id = ?
       ORDER BY created_at DESC
       LIMIT 40;`
    )
      .bind(user.id)
      .all();

    const records: SavedSeoRecord[] = (
      (results || []) as Record<string, unknown>[]
    ).map((r) => ({
      id: String(r.id || ""),
      recordType:
        String(r.record_type) === "GEMINI_ADVISOR"
          ? "GEMINI_ADVISOR"
          : "PAGE_AUDIT",
      targetUrl: String(r.target_url || ""),
      score: typeof r.score === "number" ? r.score : null,
      summary: String(r.summary || ""),
      payloadJson: String(r.payload_json || "{}"),
      createdByName: String(r.created_by_name || "Team"),
      createdAt: String(r.created_at || ""),
    }));

    return NextResponse.json({ records });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not load saved SEO records.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessSeo(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      recordType?: "PAGE_AUDIT" | "GEMINI_ADVISOR";
      targetUrl?: string;
      score?: number | null;
      summary?: string;
      payload?: unknown;
    };

    const recordType =
      body.recordType === "GEMINI_ADVISOR" ? "GEMINI_ADVISOR" : "PAGE_AUDIT";
    const targetUrl = String(
      body.targetUrl || "https://squeakykleaners.com.au/"
    ).slice(0, 300);
    const score =
      typeof body.score === "number" && Number.isFinite(body.score)
        ? Math.round(body.score)
        : null;
    const summary = String(body.summary || "SEO Audit Report").slice(0, 400);
    const payloadJson = JSON.stringify(body.payload ?? {}).slice(0, 30_000);
    const id = `SEO-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;
    const now = new Date().toISOString();

    const { env } = await getCloudflareContext({ async: true });
    await ensureSeoRecordsTable(env.DB);
    await purgeExpiredSeoRecords(env.DB);
    await env.DB.prepare(
      `INSERT INTO seo_audit_records
        (id, record_type, target_url, score, summary, payload_json, created_by_id, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`
    )
      .bind(
        id,
        recordType,
        targetUrl,
        score,
        summary,
        payloadJson,
        user.id,
        user.name,
        now
      )
      .run();

    return NextResponse.json({
      ok: true,
      record: {
        id,
        recordType,
        targetUrl,
        score,
        summary,
        payloadJson,
        createdByName: user.name,
        createdAt: now,
      } satisfies SavedSeoRecord,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not save SEO record.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessSeo(user)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").trim();
    const all = url.searchParams.get("all") === "1";

    const { env } = await getCloudflareContext({ async: true });
    await ensureSeoRecordsTable(env.DB);

    if (all) {
      await env.DB.prepare(
        `DELETE FROM seo_audit_records WHERE created_by_id = ?;`
      )
        .bind(user.id)
        .run();
      return NextResponse.json({ ok: true, deletedAll: true });
    }

    if (!id) {
      return NextResponse.json(
        { error: "Provide ?id=<recordId> or ?all=1" },
        { status: 400 }
      );
    }

    await env.DB.prepare(
      `DELETE FROM seo_audit_records WHERE id = ? AND created_by_id = ?;`
    )
      .bind(id, user.id)
      .run();

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not delete SEO record.",
      },
      { status: 500 }
    );
  }
}
