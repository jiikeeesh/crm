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

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isPhotoAdmin(user.groups)) {
    return NextResponse.json(
      {
        error:
          "Forbidden: only Admin, Developer, and Manager can bulk-delete photos from R2.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as { photoIds?: string[] };
    const photoIds = Array.from(
      new Set(
        (Array.isArray(body.photoIds) ? body.photoIds : [])
          .map((id) => String(id || "").trim())
          .filter(Boolean)
      )
    );

    if (photoIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one photo to delete." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const rows = await db
      .select()
      .from(jobPhotos)
      .where(inArray(jobPhotos.id, photoIds));

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No matching photos found." },
        { status: 404 }
      );
    }

    const { env } = await getCloudflareContext({ async: true });
    const r2Keys = rows.map((r) => r.r2Key);
    await env.PHOTOS.delete(r2Keys);

    const foundIds = rows.map((r) => r.id);
    await db.delete(jobPhotos).where(inArray(jobPhotos.id, foundIds));

    await logAudit(db, {
      actorId: user.id,
      action: "JOB_PHOTOS_BULK_DELETED",
      entityType: "JOB",
      entityId: rows[0].jobId,
      details: {
        deletedCount: rows.length,
        photoIds: foundIds,
        jobIds: Array.from(new Set(rows.map((r) => r.jobId))),
      },
    });

    return NextResponse.json({ ok: true, deletedCount: rows.length });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not bulk-delete photos from R2.",
      },
      { status: 500 }
    );
  }
}
