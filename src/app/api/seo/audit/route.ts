import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export interface SeoAuditRecommendation {
  severity: "critical" | "warning" | "good";
  title: string;
  detail: string;
}

export interface SeoPageAuditResult {
  url: string;
  finalUrl: string;
  httpStatus: number;
  score: number;
  title: string;
  metaDescription: string;
  h1Count: number;
  firstH1: string;
  h2Headings: string[];
  internalLinksCount: number;
  externalLinksCount: number;
  pageExcerpt: string;
  canonical: string;
  hasJsonLd: boolean;
  hasOgTags: boolean;
  totalImages: number;
  missingAltImages: number;
  wordCount: number;
  recommendations: SeoAuditRecommendation[];
  auditedAt: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "));
}

function isSafePublicUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("172.16.") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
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
  const targetRaw = (
    reqUrl.searchParams.get("url") || "https://squeakykleaners.com.au/"
  ).trim();

  const parsed = isSafePublicUrl(targetRaw);
  if (!parsed) {
    return NextResponse.json(
      { error: "Please provide a valid public http(s) website URL." },
      { status: 400 }
    );
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const res = await fetch(parsed.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; SqueakyKleanersSEOAuditor/1.0; +https://squeakykleaners.com.au)",
        Accept: "text/html,application/xhtml+xml",
      },
      cache: "no-store",
    });
    clearTimeout(timer);

    const html = await res.text();

    // Extract <title>
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : "";

    // Extract <meta name="description">
    const metaDescMatch =
      html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
      ) ||
      html.match(
        /<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i
      );
    const metaDescription = metaDescMatch
      ? decodeHtmlEntities(metaDescMatch[1])
      : "";

    // Extract <h1> & <h2> tags
    const h1Matches = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi));
    const h1Count = h1Matches.length;
    const firstH1 = h1Matches[0] ? stripTags(h1Matches[0][1]) : "";
    const h2Headings = Array.from(html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi))
      .map((m) => stripTags(m[1]))
      .filter(Boolean)
      .slice(0, 10);

    // Count internal vs external links
    const hrefMatches = Array.from(
      html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)
    ).map((m) => m[1].trim());
    let internalLinksCount = 0;
    let externalLinksCount = 0;
    for (const href of hrefMatches) {
      if (href.startsWith("/") || href.includes(parsed.hostname)) {
        internalLinksCount++;
      } else if (/^https?:\/\//i.test(href)) {
        externalLinksCount++;
      }
    }

    // Extract canonical
    const canonMatch =
      html.match(
        /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i
      ) ||
      html.match(
        /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["'][^>]*>/i
      );
    const canonical = canonMatch ? canonMatch[1].trim() : "";

    // Structured data (JSON-LD) & Open Graph tags
    const hasJsonLd = /<script[^>]+type=["']application\/ld\+json["']/i.test(
      html
    );
    const hasOgTags =
      /<meta[^>]+property=["']og:title["']/i.test(html) &&
      /<meta[^>]+property=["']og:description["']/i.test(html);

    // Images & missing alt check
    const imgTags = html.match(/<img\b[^>]*>/gi) || [];
    const totalImages = imgTags.length;
    let missingAltImages = 0;
    for (const tag of imgTags) {
      const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
      if (!altMatch || altMatch[1].trim() === "") {
        missingAltImages++;
      }
    }

    // Approximate visible word count
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyClean = (bodyMatch ? bodyMatch[1] : html)
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const wordCount = bodyClean ? bodyClean.split(" ").length : 0;
    const pageExcerpt = bodyClean.slice(0, 900);

    // Score & actionable "What Can Do Better" recommendations
    let score = 100;
    const recommendations: SeoAuditRecommendation[] = [];

    if (!title) {
      score -= 22;
      recommendations.push({
        severity: "critical",
        title: "Missing <title> tag",
        detail:
          "Add a clear 50–60 character SEO title with your primary service + Sydney location + Squeaky Kleaners.",
      });
    } else if (title.length < 30) {
      score -= 10;
      recommendations.push({
        severity: "warning",
        title: `SEO Title is too short (${title.length} chars)`,
        detail:
          "Expand to 45–60 characters by adding key benefits like 'Bond-Back Guarantee' or 'Greater Sydney'.",
      });
    } else if (title.length > 62) {
      score -= 8;
      recommendations.push({
        severity: "warning",
        title: `SEO Title may truncate in Google (${title.length} chars)`,
        detail:
          "Trim to 50–60 characters so your main keyword and brand name aren't cut off on mobile search results.",
      });
    } else {
      recommendations.push({
        severity: "good",
        title: `SEO Title length is optimal (${title.length} chars)`,
        detail: "Fits cleanly in Google desktop & mobile search snippets.",
      });
    }

    if (!metaDescription) {
      score -= 18;
      recommendations.push({
        severity: "critical",
        title: "Missing Meta Description",
        detail:
          "Write a 130–155 character summary with a clear CTA (e.g., 'Instant online quote, 72-hour guarantee, book online today').",
      });
    } else if (metaDescription.length < 110) {
      score -= 8;
      recommendations.push({
        severity: "warning",
        title: `Meta Description is short (${metaDescription.length} chars)`,
        detail:
          "Use 125–155 characters to stand out in search results and lift your CTR.",
      });
    } else if (metaDescription.length > 165) {
      score -= 6;
      recommendations.push({
        severity: "warning",
        title: `Meta Description is slightly long (${metaDescription.length} chars)`,
        detail:
          "Tighten to 140–158 characters so Google doesn't cut off your call-to-action.",
      });
    } else {
      recommendations.push({
        severity: "good",
        title: `Meta Description length is optimal (${metaDescription.length} chars)`,
        detail: "Well-sized for maximum click-through rate in Google Search.",
      });
    }

    if (h1Count === 0) {
      score -= 15;
      recommendations.push({
        severity: "critical",
        title: "No H1 heading found on page",
        detail:
          "Add exactly one clear H1 headline containing your target service & Sydney keyword.",
      });
    } else if (h1Count > 1) {
      score -= 7;
      recommendations.push({
        severity: "warning",
        title: `Multiple H1 headings detected (${h1Count})`,
        detail:
          "Keep only 1 main H1 per page and change secondary headlines to H2/H3 for cleaner topical hierarchy.",
      });
    } else {
      recommendations.push({
        severity: "good",
        title: "Single H1 heading structure is clean",
        detail: `H1: "${firstH1.slice(0, 80)}"`,
      });
    }

    if (!canonical) {
      score -= 8;
      recommendations.push({
        severity: "warning",
        title: "Missing Canonical URL tag",
        detail:
          "Add a self-referencing <link rel='canonical'> tag in WordPress/Yoast/RankMath to prevent duplicate indexing.",
      });
    }

    if (!hasJsonLd) {
      score -= 10;
      recommendations.push({
        severity: "warning",
        title: "No JSON-LD Schema markup detected",
        detail:
          "Add LocalBusiness / Service / FAQPage JSON-LD schema so Google can show rich stars, pricing & FAQs.",
      });
    } else {
      recommendations.push({
        severity: "good",
        title: "Structured Data (JSON-LD) detected",
        detail: "Helps Google understand your services and local Sydney business details.",
      });
    }

    if (missingAltImages > 0) {
      score -= Math.min(12, missingAltImages * 2);
      recommendations.push({
        severity: "warning",
        title: `${missingAltImages} of ${totalImages} images missing alt text`,
        detail:
          "Add descriptive alt text (e.g., 'End of lease kitchen cleaning in Bankstown NSW') to rank in Google Images and improve accessibility.",
      });
    }

    if (wordCount < 300) {
      score -= 10;
      recommendations.push({
        severity: "warning",
        title: `Thin page content (${wordCount} words)`,
        detail:
          "Aim for 500+ helpful words including service checklists, Sydney suburbs covered, pricing guide, and FAQs.",
      });
    }

    if (!hasOgTags) {
      score -= 4;
      recommendations.push({
        severity: "warning",
        title: "Incomplete Open Graph social tags",
        detail:
          "Set og:title and og:description so links shared on Facebook, WhatsApp, and Instagram look crisp.",
      });
    }

    const result: SeoPageAuditResult = {
      url: parsed.toString(),
      finalUrl: res.url || parsed.toString(),
      httpStatus: res.status,
      score: Math.max(0, Math.min(100, score)),
      title,
      metaDescription,
      h1Count,
      firstH1,
      h2Headings,
      internalLinksCount,
      externalLinksCount,
      pageExcerpt,
      canonical,
      hasJsonLd,
      hasOgTags,
      totalImages,
      missingAltImages,
      wordCount,
      recommendations,
      auditedAt: new Date().toISOString(),
    };

    return NextResponse.json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Could not fetch website page.";
    return NextResponse.json(
      { error: `Live page audit failed: ${msg}` },
      { status: 502 }
    );
  }
}
