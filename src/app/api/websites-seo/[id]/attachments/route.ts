import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { webSeoAttachments, webSeoTasks } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";

const MAX_FILE_BYTES = 1 * 1024 * 1024; // Strict 1 MB limit (same rule as Job Photos)

const ALLOWED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "svg",
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "txt",
  "zip",
]);

function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() || "attachment";
  const cleaned = base.replace(/[^a-zA-Z0-9._ -]/g, "_").trim();
  return cleaned.slice(0, 120) || "attachment";
}

function getExtension(fileName: string, contentType: string): string {
  const parts = fileName.toLowerCase().split(".");
  if (parts.length > 1) {
    const ext = parts[parts.length - 1];
    if (ALLOWED_EXTENSIONS.has(ext)) return ext;
  }
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  if (contentType === "image/gif") return "gif";
  if (contentType === "image/svg+xml") return "svg";
  if (contentType.startsWith("image/")) return "jpg";
  if (contentType === "application/pdf") return "pdf";
  return "";
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "websites_seo:manage")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: taskId } = await context.params;
  const db = await getDb();

  const task = (
    await db
      .select()
      .from(webSeoTasks)
      .where(eq(webSeoTasks.id, taskId))
      .limit(1)
  )[0];

  if (!task) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }

  // Same Completed-Lock rule: no attachments can be uploaded after completion
  if (task.status === "COMPLETED") {
    return NextResponse.json(
      {
        error:
          "This task is completed and locked. Open a new Website & SEO job to upload new attachments.",
      },
      { status: 409 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Please select a photo or file to upload." },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      {
        error: `File must be under 1 MB (received ${(file.size / 1024 / 1024).toFixed(2)} MB).`,
      },
      { status: 413 }
    );
  }

  const fileName = sanitizeFileName(file.name);
  const contentType = file.type || "application/octet-stream";
  const ext = getExtension(fileName, contentType);

  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return NextResponse.json(
      {
        error:
          "Unsupported file type. Allowed: JPG, PNG, WebP, GIF, SVG, PDF, DOC, DOCX, XLS, XLSX, CSV, TXT, ZIP.",
      },
      { status: 400 }
    );
  }

  const { env } = await getCloudflareContext({ async: true });
  const bucket = env.PHOTOS;
  if (!bucket) {
    return NextResponse.json(
      { error: "R2 storage bucket (PHOTOS) is not configured." },
      { status: 500 }
    );
  }

  const attId = await nextRecordId(db, "WEB_SEO_ATTACHMENT");
  const r2Key = `web-seo/${taskId}/${attId}.${ext}`;
  const buffer = await file.arrayBuffer();

  await bucket.put(r2Key, buffer, {
    httpMetadata: { contentType },
    customMetadata: {
      taskId,
      fileName,
      uploadedById: user.id,
    },
  });

  const now = new Date().toISOString();
  await db.insert(webSeoAttachments).values({
    id: attId,
    taskId,
    fileName,
    r2Key,
    contentType,
    sizeBytes: file.size,
    uploadedById: user.id,
    createdAt: now,
  });

  await db
    .update(webSeoTasks)
    .set({ updatedAt: now })
    .where(eq(webSeoTasks.id, taskId));

  await logAudit(db, {
    actorId: user.id,
    action: "WEB_SEO_ATTACHMENT_UPLOADED",
    entityType: "WEB_SEO_TASK",
    entityId: taskId,
    details: { attachmentId: attId, fileName, contentType, sizeBytes: file.size },
  });

  return NextResponse.json({
    ok: true,
    attachment: {
      id: attId,
      taskId,
      fileName,
      contentType,
      sizeBytes: file.size,
      createdAt: now,
    },
  });
}
