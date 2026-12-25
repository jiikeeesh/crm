import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  buildGscAuthUrl,
  getGscOAuthConfig,
} from "@/lib/google-search-console";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasPermission(user, "seo:search_console") &&
    !hasPermission(user, "analytics:view") &&
    !hasPermission(user, "admin:manage")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const cfg = getGscOAuthConfig();
  if (!cfg.isConfigured) {
    return NextResponse.json(
      {
        error:
          "Google OAuth Client Secret (GOOGLE_OAUTH_CLIENT_SECRET) is not set yet. Add it to Cloudflare Secrets first.",
      },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const nextPath = url.searchParams.get("next") || "/analytics";
  return NextResponse.redirect(buildGscAuthUrl(nextPath));
}
