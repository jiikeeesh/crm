import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { jobPhotos } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

function isPhotoAdmin(groups: string[]): boolean {
  return (
    groups.includes("OWNER") ||
    groups.includes("DEVELOPER") ||
    groups.includes("MANAGER")
  );
}

/**
 * Streams or downloads any object directly from Cloudflare R2 by its key.
 * Strictly restricted to Admin (Owner), Developer, and Manager.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPhotoAdmin(user.groups)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const key = (url.searchParams.get("key") || "").trim();
  const isDownload = url.searchParams.get("download") === "1";

  if (!key) {
    return NextResponse.json({ error: "Missing R2 key" }, { status: 400 });
  }

  const { env } = await getCloudflareContext({ async: true });
  const object = await env.PHOTOS.get(key);
  if (!object) {
    return NextResponse.json(
      { error: "Object not found in Cloudflare R2" },
      { status: 404 }
    );
  }

  const contentType =
    object.httpMetadata?.contentType || "application/octet-stream";
  const fileName = key.split("/").pop() || "photo.jpg";

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", "private, max-age=3600");
  if (isDownload) {
    headers.set(
      "Content-Disposition",
      `attachment; filename="${fileName.replace(/["\r\n]/g, "")}"`
    );
  }

  return new NextResponse(object.body, { status: 200, headers });
}

/**
 * Deletes one or more objects directly from Cloudflare R2 by key (including orphaned files
 * whose job was previously deleted) and cleans up any matching D1 job_photos rows.
 */
export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPhotoAdmin(user.groups)) {
    return NextResponse.json(
      {
        error:
          "Forbidden: only Admin, Developer, and Manager can delete files from R2.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as { r2Keys?: string[] };
    const r2Keys = Array.from(
      new Set(
        (Array.isArray(body.r2Keys) ? body.r2Keys : [])
          .map((k) => String(k || "").trim())
          .filter(Boolean)
      )
    );

    if (r2Keys.length === 0) {
      return NextResponse.json(
        { error: "Select at least one R2 file to delete." },
        { status: 400 }
      );
    }

    const { env } = await getCloudflareContext({ async: true });
    await env.PHOTOS.delete(r2Keys);

    const db = await getDb();
    await db.delete(jobPhotos).where(inArray(jobPhotos.r2Key, r2Keys));

    await logAudit(db, {
      actorId: user.id,
      action: "R2_OBJECTS_DELETED",
      entityType: "JOB",
      entityId: "R2_STORAGE",
      details: {
        deletedCount: r2Keys.length,
        r2Keys,
      },
    });

    return NextResponse.json({ ok: true, deletedCount: r2Keys.length });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not delete objects from Cloudflare R2.",
      },
      { status: 500 }
    );
  }
}
