import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { integrationSettings } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  exchangeGscCode,
  listGscSites,
  pickPreferredSiteUrl,
} from "@/lib/google-search-console";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (
    !hasPermission(user, "seo:search_console") &&
    !hasPermission(user, "analytics:view") &&
    !hasPermission(user, "admin:manage")
  ) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const oauthErr = url.searchParams.get("error");
  const state = url.searchParams.get("state") || "/analytics?tab=seo";
  const allowedTargets = new Set([
    "/seo",
    "/designer",
    "/analytics",
    "/analytics?tab=seo",
  ]);
  const targetPath = allowedTargets.has(state) ? state : "/analytics?tab=seo";
  const sep = targetPath.includes("?") ? "&" : "?";

  if (oauthErr || !code) {
    return NextResponse.redirect(
      new URL(
        `${targetPath}${sep}gscError=${encodeURIComponent(oauthErr || "missing_code")}`,
        request.url
      )
    );
  }

  try {
    const { accessToken, refreshToken } = await exchangeGscCode(code);
    const sites = await listGscSites(accessToken);
    const siteUrl = pickPreferredSiteUrl(sites);

    const db = await getDb();
    const now = new Date().toISOString();

    await db
      .insert(integrationSettings)
      .values({
        id: "DEFAULT",
        gscRefreshToken: refreshToken,
        gscSiteUrl: siteUrl,
        updatedById: user.id,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: integrationSettings.id,
        set: {
          ...(refreshToken ? { gscRefreshToken: refreshToken } : {}),
          ...(siteUrl ? { gscSiteUrl: siteUrl } : {}),
          updatedById: user.id,
          updatedAt: now,
        },
      });

    return NextResponse.redirect(
      new URL(`${targetPath}${sep}gscConnected=1`, request.url)
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not connect Search Console";
    return NextResponse.redirect(
      new URL(`${targetPath}${sep}gscError=${encodeURIComponent(msg)}`, request.url)
    );
  }
}
