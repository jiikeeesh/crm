import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { integrationSettings } from "@/db/schema";

const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export function getGscOAuthConfig() {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com"
  ).replace(/\/$/, "");
  const redirectUri = `${baseUrl}/api/auth/callback/google`;
  return {
    clientId,
    clientSecret,
    redirectUri,
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    isConfigured: Boolean(clientId && clientSecret),
  };
}

const ALLOWED_RETURN_PATHS = new Set([
  "/seo",
  "/designer",
  "/analytics",
  "/analytics?tab=seo",
]);

export function buildGscAuthUrl(nextPath = "/analytics?tab=seo"): string {
  const cfg = getGscOAuthConfig();
  const safeNext = ALLOWED_RETURN_PATHS.has(nextPath)
    ? nextPath
    : "/analytics?tab=seo";
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: GSC_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: safeNext,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGscCode(code: string): Promise<{
  accessToken: string;
  refreshToken: string | null;
}> {
  const cfg = getGscOAuthConfig();
  if (!cfg.isConfigured) {
    throw new Error(
      "GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET must be configured."
    );
  }
  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: "authorization_code",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = (await res.text()).slice(0, 260);
    throw new Error(`Google token exchange failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
  };
  if (!data.access_token) {
    throw new Error("Google OAuth did not return an access token.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
  };
}

async function mintGscAccessToken(refreshToken: string): Promise<string> {
  const cfg = getGscOAuthConfig();
  if (!cfg.isConfigured) {
    throw new Error(
      "GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are not configured."
    );
  }
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = (await res.text()).slice(0, 260);
    throw new Error(
      `Google token refresh failed (${res.status}): ${errText}`
    );
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Could not refresh Google Search Console access token.");
  }
  return data.access_token;
}

export async function listGscSites(
  accessToken: string
): Promise<{ siteUrl: string; permissionLevel: string }[]> {
  const res = await fetch("https://www.googleapis.com/webmasters/v3/sites", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    siteEntry?: { siteUrl?: string; permissionLevel?: string }[];
  };
  return (data.siteEntry || [])
    .filter((s) => Boolean(s.siteUrl))
    .map((s) => ({
      siteUrl: s.siteUrl!,
      permissionLevel: s.permissionLevel || "siteUser",
    }));
}

export function pickPreferredSiteUrl(
  sites: { siteUrl: string }[]
): string | null {
  const override = (process.env.GOOGLE_GSC_SITE_URL || "").trim();
  if (override) return override;
  const squeaky = sites.find((s) =>
    s.siteUrl.toLowerCase().includes("squeakykleaners")
  );
  return squeaky?.siteUrl || sites[0]?.siteUrl || null;
}

export interface GscRowItem {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscAnalyticsResponse {
  connected: boolean;
  configured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  redirectUri: string;
  siteUrl: string | null;
  availableSites?: string[];
  days: number;
  startDate: string;
  endDate: string;
  totals: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  };
  daily: GscRowItem[];
  topQueries: GscRowItem[];
  topPages: GscRowItem[];
  error?: string;
}

interface RawGscRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

async function queryGsc(
  accessToken: string,
  siteUrl: string,
  payload: Record<string, unknown>
): Promise<RawGscRow[]> {
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
    siteUrl
  )}/searchAnalytics/query`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!res.ok) {
    const errBody = (await res.text()).slice(0, 260);
    throw new Error(`Search Console API HTTP ${res.status}: ${errBody}`);
  }
  const json = (await res.json()) as { rows?: RawGscRow[] };
  return json.rows || [];
}

function mapRows(rows: RawGscRow[]): GscRowItem[] {
  return rows.map((r) => ({
    key: r.keys?.[0] || "",
    clicks: Math.round(r.clicks || 0),
    impressions: Math.round(r.impressions || 0),
    ctr: Number(((r.ctr || 0) * 100).toFixed(2)),
    position: Number((r.position || 0).toFixed(1)),
  }));
}

export async function fetchGscAnalytics(
  db: Database,
  daysInput = 28,
  overrideSiteUrl?: string | null
): Promise<GscAnalyticsResponse> {
  const cfg = getGscOAuthConfig();
  const days = daysInput === 7 || daysInput === 90 ? daysInput : 28;
  // Include fresh ("all") dataState up to today so recent clicks/impressions appear promptly
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);

  const empty: GscAnalyticsResponse = {
    connected: false,
    configured: cfg.isConfigured,
    hasClientId: cfg.hasClientId,
    hasClientSecret: cfg.hasClientSecret,
    redirectUri: cfg.redirectUri,
    siteUrl: null,
    days,
    startDate,
    endDate,
    totals: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    daily: [],
    topQueries: [],
    topPages: [],
  };

  const settings = (
    await db
      .select({
        gscRefreshToken: integrationSettings.gscRefreshToken,
        gscSiteUrl: integrationSettings.gscSiteUrl,
      })
      .from(integrationSettings)
      .where(eq(integrationSettings.id, "DEFAULT"))
      .limit(1)
  )[0];

  const refreshToken = (settings?.gscRefreshToken || "").trim();
  if (!cfg.isConfigured || !refreshToken) {
    return empty;
  }

  try {
    const accessToken = await mintGscAccessToken(refreshToken);
    const sites = await listGscSites(accessToken).catch(() => []);
    const availableSites = sites.map((s) => s.siteUrl).filter(Boolean);

    const requestedSite = (overrideSiteUrl || "").trim();
    let siteUrl =
      (requestedSite && availableSites.includes(requestedSite)
        ? requestedSite
        : "") ||
      (process.env.GOOGLE_GSC_SITE_URL || "").trim() ||
      (settings?.gscSiteUrl || "").trim();

    if (!siteUrl) {
      siteUrl = pickPreferredSiteUrl(sites) || "";
      if (siteUrl) {
        await db
          .update(integrationSettings)
          .set({ gscSiteUrl: siteUrl })
          .where(eq(integrationSettings.id, "DEFAULT"));
      }
    }

    if (!siteUrl) {
      return {
        ...empty,
        connected: true,
        availableSites,
        error:
          "Connected to Google, but no verified Search Console property was found on this Google account.",
      };
    }

    const [dailyRaw, queriesRaw, pagesRaw] = await Promise.all([
      queryGsc(accessToken, siteUrl, {
        startDate,
        endDate,
        dimensions: ["date"],
        dataState: "all",
        rowLimit: days,
      }),
      queryGsc(accessToken, siteUrl, {
        startDate,
        endDate,
        dimensions: ["query"],
        dataState: "all",
        rowLimit: 25,
      }),
      queryGsc(accessToken, siteUrl, {
        startDate,
        endDate,
        dimensions: ["page"],
        dataState: "all",
        rowLimit: 25,
      }),
    ]);

    const daily = mapRows(dailyRaw);
    const topQueries = mapRows(queriesRaw);
    const topPages = mapRows(pagesRaw);

    const totalClicks = daily.reduce((s, r) => s + r.clicks, 0);
    const totalImpressions = daily.reduce((s, r) => s + r.impressions, 0);
    const avgCtr =
      totalImpressions > 0
        ? Number(((totalClicks / totalImpressions) * 100).toFixed(2))
        : 0;
    const weightedPos =
      totalImpressions > 0
        ? Number(
            (
              daily.reduce((s, r) => s + r.position * r.impressions, 0) /
              totalImpressions
            ).toFixed(1)
          )
        : 0;

    return {
      connected: true,
      configured: true,
      hasClientId: cfg.hasClientId,
      hasClientSecret: cfg.hasClientSecret,
      redirectUri: cfg.redirectUri,
      siteUrl,
      availableSites,
      days,
      startDate,
      endDate,
      totals: {
        clicks: totalClicks,
        impressions: totalImpressions,
        ctr: avgCtr,
        position: weightedPos,
      },
      daily,
      topQueries,
      topPages,
    };
  } catch (err) {
    const rawMsg =
      err instanceof Error
        ? err.message
        : "Could not load Google Search Console data.";
    const isExpiredToken =
      /invalid_grant|expired or revoked|token refresh failed/i.test(rawMsg);
    return {
      ...empty,
      connected: !isExpiredToken,
      siteUrl: settings?.gscSiteUrl || null,
      error: isExpiredToken
        ? "Google Search Console authorization expired or was revoked. Click Reconnect Google Search Console to restore live SEO data. (Tip: Publish your Google Cloud OAuth app to Production so tokens don't expire every 7 days.)"
        : rawMsg,
    };
  }
}
