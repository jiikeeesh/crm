import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getTechomApiConfig } from "@/lib/techom-calling";

/**
 * Authenticated proxy to stream/download a Techom call recording
 * (`GET /api/v1/recording?uuid=...`) without exposing TECHOM_CALLING_API_KEY
 * to the browser. Strictly restricted to roles with Techom/Ringotel access.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasPermission(user, "ringotel:access") &&
    !hasPermission(user, "ringotel:call_alerts")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const uuid = (new URL(request.url).searchParams.get("uuid") || "").trim();
  if (!uuid) {
    return NextResponse.json({ error: "Missing call uuid" }, { status: 400 });
  }

  const { apiKey, baseUrl, configured } = getTechomApiConfig();
  if (!configured) {
    return NextResponse.json(
      { error: "TECHOM_CALLING_API_KEY is not configured." },
      { status: 503 }
    );
  }

  try {
    const upstream = await fetch(
      `${baseUrl}/recording?uuid=${encodeURIComponent(uuid)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        redirect: "follow",
        cache: "no-store",
      }
    );

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Recording unavailable (HTTP ${upstream.status})` },
        { status: upstream.status }
      );
    }

    const contentType = upstream.headers.get("content-type") || "audio/mpeg";
    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="call-${uuid}.mp3"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch recording from Techom." },
      { status: 502 }
    );
  }
}
