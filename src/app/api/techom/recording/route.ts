import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getTechomApiConfig } from "@/lib/techom-calling";

/**
 * Authenticated proxy to stream/download a Techom call recording
 * (`GET /api/v1/recording?uuid=...`) without exposing TECHOM_CALLING_API_KEY
 * to the browser.
 *
 * Uses a 2-step redirect (`redirect: "manual"` -> clean fetch to signed S3 URL
 * without the Bearer header) so AWS S3 never rejects the signed request.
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
    // Step 1: Ask Techom API for the signed recording redirect URL
    const step1 = await fetch(
      `${baseUrl}/recording?uuid=${encodeURIComponent(uuid)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        redirect: "manual",
        cache: "no-store",
      }
    );

    let mediaRes: Response;
    const redirectLocation = step1.headers.get("location");
    if (
      step1.status >= 300 &&
      step1.status < 400 &&
      redirectLocation
    ) {
      // Step 2: Fetch signed S3 URL cleanly WITHOUT forwarding Bearer Authorization
      mediaRes = await fetch(redirectLocation, { cache: "no-store" });
    } else {
      mediaRes = step1;
    }

    if (!mediaRes.ok) {
      return NextResponse.json(
        {
          error:
            mediaRes.status === 404
              ? "Recording file is not available in Techom storage for this call (it may not have been recorded or is still processing)."
              : `Recording unavailable (HTTP ${mediaRes.status})`,
        },
        { status: mediaRes.status }
      );
    }

    const contentType =
      mediaRes.headers.get("content-type") ||
      (redirectLocation?.includes(".wav") ? "audio/wav" : "audio/mpeg");
    const ext = contentType.includes("wav") ? "wav" : "mp3";
    const buf = await mediaRes.arrayBuffer();

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="call-${uuid}.${ext}"`,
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
