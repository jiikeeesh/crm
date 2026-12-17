import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "@/db";
import { webSeoAttachments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export async function GET(
  _request: Request,
  context: { params: Promise<{ attachmentId: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "websites_seo:manage")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { attachmentId } = await context.params;
  const db = await getDb();

  const att = (
    await db
      .select()
      .from(webSeoAttachments)
      .where(eq(webSeoAttachments.id, attachmentId))
      .limit(1)
  )[0];

  if (!att) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  const { env } = await getCloudflareContext({ async: true });
  const bucket = env.PHOTOS;
  if (!bucket) {
    return NextResponse.json(
      { error: "R2 storage bucket (PHOTOS) is not configured." },
      { status: 500 }
    );
  }

  const object = await bucket.get(att.r2Key);
  if (!object) {
    return NextResponse.json(
      { error: "File not found in R2 storage." },
      { status: 404 }
    );
  }

  const isInlineSafe =
    (att.contentType.startsWith("image/") && att.contentType !== "image/svg+xml") ||
    att.contentType === "application/pdf";

  const disposition = isInlineSafe
    ? `inline; filename="${att.fileName.replace(/"/g, "")}"`
    : `attachment; filename="${att.fileName.replace(/"/g, "")}"`;

  return new NextResponse(object.body as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": att.contentType || "application/octet-stream",
      "Content-Disposition": disposition,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
