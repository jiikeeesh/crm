import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscriptions } from "@/db/schema";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHtmlPage(params: {
  title: string;
  heading: string;
  badge: string;
  badgeColor: string;
  bodyHtml: string;
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)} — Squeaky Kleaners CRM</title>
</head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:48px auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(7,34,43,0.08);">
    <div style="background:#07222b;padding:22px 24px;border-bottom:4px solid #f5b841;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#f5b841;">Squeaky Kleaners CRM • Operations Records</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;color:#ffffff;">${escapeHtml(params.heading)}</h1>
    </div>
    <div style="padding:24px;">
      <div style="display:inline-block;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${params.badgeColor};color:#ffffff;margin-bottom:14px;">
        ${escapeHtml(params.badge)}
      </div>
      ${params.bodyHtml}
      <div style="margin-top:22px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;">
        <a href="/records" style="display:inline-block;padding:11px 22px;background:#0a6c7a;color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;border-radius:10px;">
          Open Operations → Records
        </a>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const cleanToken = String(token || "").trim();

  if (!cleanToken) {
    return new NextResponse(
      renderHtmlPage({
        title: "Invalid Link",
        heading: "Invalid Notice Link",
        badge: "Not Found",
        badgeColor: "#dc2626",
        bodyHtml: `<p style="font-size:14px;line-height:1.6;color:#475569;margin:0;">This subscription notice link is missing or invalid.</p>`,
      }),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const db = await getDb();
  const sub = (
    await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.noticeToken, cleanToken))
      .limit(1)
  )[0];

  if (!sub) {
    return new NextResponse(
      renderHtmlPage({
        title: "Link Expired",
        heading: "Notice Link Expired or Not Found",
        badge: "Expired",
        badgeColor: "#d97706",
        bodyHtml: `<p style="font-size:14px;line-height:1.6;color:#475569;margin:0;">This subscription record may have been renewed or deleted. Please open Operations &rarr; Records in the CRM to check its latest status.</p>`,
      }),
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const now = new Date().toISOString();
  const alreadyNoticed = Boolean(sub.adminNoticedAt);

  if (!alreadyNoticed) {
    await db
      .update(subscriptions)
      .set({
        adminNoticedAt: now,
        adminNoticedBy: "Admin (Email Button)",
        updatedAt: now,
      })
      .where(eq(subscriptions.id, sub.id));
  }

  return new NextResponse(
    renderHtmlPage({
      title: "Subscription Noticed",
      heading: alreadyNoticed
        ? "Already Marked as Noticed"
        : "Subscription Renewal Noticed",
      badge: "✓ Noticed Confirmed",
      badgeColor: "#059669",
      bodyHtml: `
        <p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 14px;">
          Thank you! <strong>${escapeHtml(sub.name)}</strong>${sub.provider ? ` (${escapeHtml(sub.provider)})` : ""} has been marked as <strong>Noticed</strong>.
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;font-size:13px;color:#334155;line-height:1.6;">
          <div><strong>Record ID:</strong> <span style="font-family:monospace;">${escapeHtml(sub.id)}</span></div>
          <div><strong>End / Renewal Date:</strong> ${escapeHtml(sub.endDate)}</div>
          <div><strong>Escalation Status:</strong> 5-day Developer escalation is cancelled.</div>
        </div>
      `,
    }),
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
