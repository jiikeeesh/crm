import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

function extractLocs(xml: string): string[] {
  const matches = Array.from(
    xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi)
  );
  return matches
    .map((m) => m[1].trim())
    .filter((u) => /^https?:\/\//i.test(u));
}

function resolveOrigin(raw?: string | null): string {
  const fallback = "https://squeakykleaners.com.au";
  const val = (raw || "").trim();
  if (!val) return fallback;
  if (val.startsWith("sc-domain:")) {
    return `https://${val.replace(/^sc-domain:/, "").replace(/\/+$/, "")}`;
  }
  try {
    const u = new URL(val.startsWith("http") ? val : `https://${val}`);
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.")
    ) {
      return fallback;
    }
    return u.origin;
  } catch {
    return fallback;
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; SqueakyKleanersSEOAuditor/1.0; +https://squeakykleaners.com.au)",
        Accept: "application/xml,text/xml,*/*",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasPermission(user, "seo:hub") &&
    !hasPermission(user, "seo:search_console") &&
    !hasPermission(user, "analytics:view") &&
    !hasPermission(user, "admin:manage")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const reqUrl = new URL(request.url);
  const origin = resolveOrigin(reqUrl.searchParams.get("site"));

  const candidates = [
    `${origin}/sitemap_index.xml`,
    `${origin}/sitemap.xml`,
    `${origin}/wp-sitemap.xml`,
  ];

  let rootXml: string | null = null;
  let sitemapUrl = candidates[0];
  for (const candidate of candidates) {
    const text = await fetchTextWithTimeout(candidate);
    if (text && (text.includes("<sitemapindex") || text.includes("<urlset"))) {
      rootXml = text;
      sitemapUrl = candidate;
      break;
    }
  }

  if (!rootXml) {
    return NextResponse.json(
      { error: `Could not find a live XML sitemap at ${origin}.` },
      { status: 502 }
    );
  }

  const urls: string[] = [];

  if (rootXml.includes("<sitemapindex")) {
    const childSitemaps = extractLocs(rootXml).slice(0, 12);
    const childXmls = await Promise.all(
      childSitemaps.map((childUrl) => fetchTextWithTimeout(childUrl))
    );
    for (const xml of childXmls) {
      if (!xml) continue;
      for (const loc of extractLocs(xml)) {
        if (!/\.xml(\?|$)/i.test(loc)) {
          urls.push(loc);
        }
      }
    }
  } else {
    for (const loc of extractLocs(rootXml)) {
      if (!/\.xml(\?|$)/i.test(loc)) {
        urls.push(loc);
      }
    }
  }

  const deduped = Array.from(new Set(urls));
  // Sort homepage first, then alphabetically by path
  deduped.sort((a, b) => {
    const pa = a.replace(/^https?:\/\/[^/]+/, "") || "/";
    const pb = b.replace(/^https?:\/\/[^/]+/, "") || "/";
    if (pa === "/" && pb !== "/") return -1;
    if (pb === "/" && pa !== "/") return 1;
    return pa.localeCompare(pb);
  });

  return NextResponse.json({
    ok: true,
    sitemapUrl,
    totalUrls: deduped.length,
    urls: deduped.slice(0, 200),
    importedAt: new Date().toISOString(),
  });
}
