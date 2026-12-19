import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cleaners, jobPhotos, jobs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

function isPhotoAdmin(groups: string[]): boolean {
  return (
    groups.includes("OWNER") ||
    groups.includes("DEVELOPER") ||
    groups.includes("MANAGER")
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ photoId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { photoId } = await context.params;
  const isDownload = new URL(request.url).searchParams.get("download") === "1";
  const db = await getDb();

  const photo = (
    await db
      .select()
      .from(jobPhotos)
      .where(eq(jobPhotos.id, photoId))
      .limit(1)
  )[0];

  if (!photo) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  // Only Admin (Owner), Developer, and Manager can download cleaner photos
  if (isDownload && !isPhotoAdmin(user.groups)) {
    return NextResponse.json(
      { error: "Forbidden: only Admin, Developer, and Manager can download photos." },
      { status: 403 }
    );
  }

  // Sales Rep, Manager, and Owner all have jobs:read -> can view any job photo.
  // Cleaners can view photos for their own assigned/offered jobs.
  let allowed = hasPermission(user, "jobs:read");
  if (!allowed && hasPermission(user, "cleaner:portal")) {
    const [myCleanerRows, jobRows] = await Promise.all([
      db.select().from(cleaners).where(eq(cleaners.userId, user.id)).limit(1),
      db.select().from(jobs).where(eq(jobs.id, photo.jobId)).limit(1),
    ]);
    const myCleaner = myCleanerRows[0];
    const job = jobRows[0];
    if (
      myCleaner &&
      job &&
      (job.cleanerId === myCleaner.id || job.offeredCleanerId === myCleaner.id)
    ) {
      allowed = true;
    }
  }

  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { env } = await getCloudflareContext({ async: true });
  const object = await env.PHOTOS.get(photo.r2Key);
  if (!object) {
    return NextResponse.json(
      { error: "Photo object missing in R2 storage" },
      { status: 404 }
    );
  }

  const contentType =
    object.httpMetadata?.contentType || photo.contentType || "image/jpeg";
  const ext =
    contentType.split("/")[1]?.replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", "private, max-age=3600");
  if (isDownload) {
    headers.set(
      "Content-Disposition",
      `attachment; filename="${photo.jobId}-${photo.phase.toLowerCase()}-${photo.id}.${ext}"`
    );
  }

  return new NextResponse(object.body, { status: 200, headers });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ photoId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isPhotoAdmin(user.groups)) {
    return NextResponse.json(
      {
        error:
          "Forbidden: only Admin, Developer, and Manager can delete photos from R2 storage.",
      },
      { status: 403 }
    );
  }

  const { photoId } = await context.params;
  const db = await getDb();

  const photo = (
    await db
      .select()
      .from(jobPhotos)
      .where(eq(jobPhotos.id, photoId))
      .limit(1)
  )[0];

  if (!photo) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }

  const { env } = await getCloudflareContext({ async: true });
  await env.PHOTOS.delete(photo.r2Key);
  await db.delete(jobPhotos).where(eq(jobPhotos.id, photo.id));

  await logAudit(db, {
    actorId: user.id,
    action: "JOB_PHOTO_DELETED",
    entityType: "JOB",
    entityId: photo.jobId,
    details: {
      photoId: photo.id,
      phase: photo.phase,
      r2Key: photo.r2Key,
    },
  });

  return NextResponse.json({ ok: true, deletedId: photo.id });
}
