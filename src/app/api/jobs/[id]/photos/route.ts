import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { cleaners, jobPhotos, jobs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

const MAX_BYTES = 1 * 1024 * 1024; // 1 MB max per photo

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: jobId } = await context.params;
  const db = await getDb();

  const job = (
    await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  )[0];
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  // Authorize: Owner/Manager (jobs:manage) OR the assigned Cleaner
  const canManageJobs = hasPermission(user, "jobs:manage");
  let isAssignedCleaner = false;
  if (hasPermission(user, "cleaner:portal")) {
    const myCleaner = (
      await db
        .select()
        .from(cleaners)
        .where(eq(cleaners.userId, user.id))
        .limit(1)
    )[0];
    if (myCleaner && job.cleanerId === myCleaner.id) {
      isAssignedCleaner = true;
    }
  }

  if (!canManageJobs && !isAssignedCleaner) {
    return NextResponse.json(
      { error: "Forbidden: you cannot upload photos for this job." },
      { status: 403 }
    );
  }

  const formData = await request.formData();
  const phase = String(formData.get("phase") || "")
    .trim()
    .toUpperCase();
  const caption = String(formData.get("caption") || "").trim() || null;
  const file = formData.get("file");

  if (phase !== "BEFORE" && phase !== "AFTER") {
    return NextResponse.json(
      { error: "Photo phase must be BEFORE or AFTER." },
      { status: 400 }
    );
  }

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Please capture or select an image file." },
      { status: 400 }
    );
  }

  if (!file.type.startsWith("image/")) {
    return NextResponse.json(
      { error: "Only image files (JPG, PNG, WebP, HEIC) are allowed." },
      { status: 400 }
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image must be less than 1 MB." },
      { status: 400 }
    );
  }

  const photoId = await nextRecordId(db, "JOB_PHOTO");
  const ext =
    file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
  const r2Key = `jobs/${jobId}/${phase.toLowerCase()}/${photoId}.${ext}`;
  const now = new Date().toISOString();

  const { env } = await getCloudflareContext({ async: true });
  const bytes = await file.arrayBuffer();

  await env.PHOTOS.put(r2Key, bytes, {
    httpMetadata: {
      contentType: file.type,
    },
    customMetadata: {
      jobId,
      phase,
      uploadedById: user.id,
    },
  });

  await db.insert(jobPhotos).values({
    id: photoId,
    jobId,
    phase,
    r2Key,
    contentType: file.type,
    caption,
    uploadedById: user.id,
    createdAt: now,
  });

  await logAudit(db, {
    actorId: user.id,
    action: "JOB_PHOTO_UPLOADED",
    entityType: "JOB",
    entityId: jobId,
    details: { photoId, phase, r2Key, contentType: file.type, bytes: file.size },
  });

  return NextResponse.json({
    ok: true,
    photo: {
      id: photoId,
      jobId,
      phase,
      url: `/api/photos/${photoId}`,
      createdAt: now,
    },
  });
}
