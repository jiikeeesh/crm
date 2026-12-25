import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { syncWebsiteLeads } from "@/lib/website-leads-sync";

/**
 * Instant push webhook for Website Quote Calculator (Apps Script -> CRM).
 * Verifies X-Webhook-Secret or Authorization: Bearer <CRM_WEBHOOK_SECRET>
 * and immediately imports unsynced rows from `website_quote_leads`.
 */
export async function POST(request: Request) {
  const configuredSecret = (
    process.env.CRM_WEBHOOK_SECRET ||
    process.env.PAYMENT_WEBHOOK_SECRET ||
    ""
  ).trim();

  if (configuredSecret) {
    const headerSecret = (
      request.headers.get("x-webhook-secret") || ""
    ).trim();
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

  try {
    const db = await getDb();
    await ensureSeeded(db);
    const result = await syncWebsiteLeads(db);
    return NextResponse.json({
      ok: true,
      synced: result.synced,
      leadIds: result.leadIds,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync website leads.",
      },
      { status: 500 }
    );
  }
}
