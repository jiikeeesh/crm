import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { voicemails } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

/**
 * Streams a stored voicemail / call recording from Cloudflare R2.
 * Accessible to Sales Rep, Owner (Admin), and Developer (`ringotel:call_alerts` / `ringotel:access`).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasPermission(user, "ringotel:call_alerts") &&
    !hasPermission(user, "ringotel:access")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const row = (
    await db.select().from(voicemails).where(eq(voicemails.id, id)).limit(1)
  )[0];
  if (!row) {
    return NextResponse.json({ error: "Voicemail not found." }, { status: 404 });
  }

  const { env } = await getCloudflareContext({ async: true });
  if (!env?.PHOTOS) {
    return NextResponse.json(
      { error: "R2 storage unavailable." },
      { status: 503 }
    );
  }

  const obj = await env.PHOTOS.get(row.r2Key);
  if (!obj) {
    return NextResponse.json(
      { error: "Audio file not found in storage." },
      { status: 404 }
    );
  }

  const buf = await obj.arrayBuffer();
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": row.contentType || "audio/mpeg",
      "Content-Disposition": `inline; filename="${row.id}.${row.contentType.includes("wav") ? "wav" : "mp3"}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}

/**
 * Permanently deletes a voicemail from BOTH Cloudflare R2 and D1.
 * Strictly restricted to Developer and Owner (Admin) via `records:delete`.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user, "records:delete")) {
    return NextResponse.json(
      { error: "Forbidden: only Developer and Admin/Owner can delete voicemails." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const db = await getDb();
  const row = (
    await db.select().from(voicemails).where(eq(voicemails.id, id)).limit(1)
  )[0];
  if (!row) {
    return NextResponse.json({ error: "Voicemail not found." }, { status: 404 });
  }

  try {
    const { env } = await getCloudflareContext({ async: true });
    if (env?.PHOTOS && row.r2Key) {
      await env.PHOTOS.delete(row.r2Key);
    }
  } catch {
    // Best-effort R2 cleanup
  }

  await db.delete(voicemails).where(eq(voicemails.id, id));

  return NextResponse.json({ ok: true, id });
}
