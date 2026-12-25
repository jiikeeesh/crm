import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export interface GeminiSeoAnalysisResponse {
  model: string;
  summary: string;
  priorityActions: {
    priority: "HIGH" | "MEDIUM" | "QUICK_WIN";
    title: string;
    detail: string;
  }[];
  suggestedTitle: string;
  suggestedMetaDescription: string;
  suggestedH1?: string;
  keywordIdeas: string[];
  rawText?: string;
}

interface SeoGeminiRequestBody {
  mode?: "advisor" | "page_audit";
  question?: string;
  siteUrl?: string | null;
  days?: number;
  startDate?: string | null;
  endDate?: string | null;
  gscConnected?: boolean;
  totals?: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  } | null;
  topQueries?: {
    key: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }[];
  topPages?: {
    key: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }[];
  pageAudit?: {
    url: string;
    score: number;
    title: string;
    metaDescription: string;
    h1Count: number;
    firstH1: string;
    h2Headings?: string[];
    internalLinksCount?: number;
    externalLinksCount?: number;
    pageExcerpt?: string;
    wordCount: number;
    missingAltImages: number;
    totalImages: number;
    hasJsonLd: boolean;
  } | null;
}

const DEFAULT_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-2.5-pro",
];

function extractJsonBlock(text: string): Record<string, unknown> | null {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<
          string,
          unknown
        >;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function POST(request: Request) {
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

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured on the server." },
      { status: 500 }
    );
  }

  let body: SeoGeminiRequestBody = {};
  try {
    body = (await request.json()) as SeoGeminiRequestBody;
  } catch {
    body = {};
  }

  const mode = body.mode === "page_audit" ? "page_audit" : "advisor";
  const question =
    (body.question || "").trim() ||
    (mode === "page_audit"
      ? "Perform a deep on-page SEO audit of this exact webpage HTML (Title, Meta Description, H1, H2s, content excerpt, links, schema, images) and give concrete, copy-pasteable improvements."
      : "Analyze our exact live Google Search Console data and website audit, and give specific, high-impact SEO improvements we should do next for Squeaky Kleaners in Greater Sydney.");

  // Format all numbers with explicit units so Gemini never misreads CTR or invents metrics
  const gscSummary =
    body.gscConnected && body.totals
      ? {
          connected: true,
          property: body.siteUrl || "https://squeakykleaners.com.au/",
          dateRange:
            body.startDate && body.endDate
              ? `${body.startDate} to ${body.endDate} (${body.days || 28} days)`
              : `Last ${body.days || 28} days`,
          totalClicks: body.totals.clicks,
          totalImpressions: body.totals.impressions,
          averageCtrPercent: `${Number(body.totals.ctr || 0).toFixed(2)}%`,
          averageGooglePosition: `#${Number(body.totals.position || 0).toFixed(1)}`,
          topQueries: (body.topQueries || []).slice(0, 15).map((q) => ({
            query: q.key,
            clicks: q.clicks,
            impressions: q.impressions,
            ctrPercent: `${Number(q.ctr || 0).toFixed(2)}%`,
            avgPosition: `#${Number(q.position || 0).toFixed(1)}`,
          })),
          topPages: (body.topPages || []).slice(0, 12).map((p) => ({
            url: p.key,
            clicks: p.clicks,
            impressions: p.impressions,
            ctrPercent: `${Number(p.ctr || 0).toFixed(2)}%`,
            avgPosition: `#${Number(p.position || 0).toFixed(1)}`,
          })),
        }
      : {
          connected: false,
          note: "Google Search Console data is not connected or has no metrics in this request. Do NOT invent any clicks, impressions, or CTR numbers.",
        };

  const contextPayload = {
    business:
      "Squeaky Kleaners Pty Ltd (Greater Sydney, NSW, Australia) — End of Lease / Bond Cleaning, Carpet & Upholstery Steam Cleaning, Tile & Grout, Pressure Cleaning, Airbnb Cleaning, and Rubbish Removal.",
    analysisMode: mode,
    googleSearchConsole: gscSummary,
    liveAuditedPage: body.pageAudit
      ? {
          url: body.pageAudit.url,
          onPageScoreOutOf100: body.pageAudit.score,
          currentTitle: body.pageAudit.title,
          currentTitleLengthChars: body.pageAudit.title.length,
          currentMetaDescription: body.pageAudit.metaDescription,
          currentMetaDescriptionLengthChars:
            body.pageAudit.metaDescription.length,
          h1Count: body.pageAudit.h1Count,
          currentH1: body.pageAudit.firstH1,
          h2Headings: (body.pageAudit.h2Headings || []).slice(0, 10),
          wordCount: body.pageAudit.wordCount,
          internalLinksCount: body.pageAudit.internalLinksCount ?? null,
          externalLinksCount: body.pageAudit.externalLinksCount ?? null,
          missingAltImages: `${body.pageAudit.missingAltImages} of ${body.pageAudit.totalImages}`,
          hasJsonLdSchema: body.pageAudit.hasJsonLd,
          visibleTextExcerpt: (body.pageAudit.pageExcerpt || "").slice(0, 800),
        }
      : null,
  };

  const prompt = [
    "You are an expert Australian local SEO strategist advising Squeaky Kleaners Pty Ltd (Greater Sydney, NSW).",
    "",
    "STRICT DATA ACCURACY RULES:",
    "1. ONLY reference exact numbers, URLs, titles, headings, and search queries that appear in the LIVE CRM SEO CONTEXT JSON below.",
    "2. NEVER fabricate, guess, or inflate clicks, impressions, CTR percentages, rankings, or page URLs.",
    "3. Note that averageCtrPercent and ctrPercent are ALREADY formatted as percentages (e.g. '4.52%' means 4.52%, NOT 452%).",
    "4. If liveAuditedPage is provided, directly critique its REAL currentTitle, currentMetaDescription, currentH1, h2Headings, and visibleTextExcerpt.",
    "",
    `USER REQUEST: ${question}`,
    "",
    "LIVE CRM SEO CONTEXT (JSON):",
    JSON.stringify(contextPayload, null, 2),
    "",
    "Respond ONLY with valid JSON (no markdown fences) matching this exact structure:",
    "{",
    '  "summary": "2-3 concise, strictly factual sentences citing real metrics/findings from the JSON above.",',
    '  "priorityActions": [',
    '    { "priority": "HIGH" | "QUICK_WIN" | "MEDIUM", "title": "Short action title", "detail": "Specific, actionable fix referencing real URLs, real H1/title/meta text, or real GSC queries from the JSON." }',
    "  ],",
    '  "suggestedTitle": "Optimized 50-60 char SEO title for the audited/main page",',
    '  "suggestedMetaDescription": "Optimized 135-155 char meta description with Sydney & strong CTA",',
    '  "suggestedH1": "Optimized primary H1 headline for the audited page (if applicable)",',
    '  "keywordIdeas": ["5-8 high-intent Sydney local keyword ideas to target next"]',
    "}",
    "Provide 4 to 6 high-impact, concrete priorityActions.",
  ].join("\n");

  const customModel = (process.env.GEMINI_MODEL || "").trim();
  const modelsToTry = customModel
    ? [customModel, ...DEFAULT_MODELS.filter((m) => m !== customModel)]
    : DEFAULT_MODELS;

  let lastError = "Gemini API request failed.";

  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: "application/json",
          },
        }),
        cache: "no-store",
      });

      if (!res.ok) {
        const errText = (await res.text()).slice(0, 260);
        lastError = `Gemini (${model}) HTTP ${res.status}: ${errText}`;
        if (res.status === 404) continue;
        return NextResponse.json({ error: lastError }, { status: 502 });
      }

      const json = (await res.json()) as {
        candidates?: {
          content?: { parts?: { text?: string }[] };
        }[];
      };
      const rawText =
        json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim() || "";

      if (!rawText) {
        lastError = `Gemini (${model}) returned an empty response.`;
        continue;
      }

      const parsed = extractJsonBlock(rawText);
      if (!parsed) {
        return NextResponse.json<GeminiSeoAnalysisResponse>({
          model,
          summary: rawText.slice(0, 600),
          priorityActions: [],
          suggestedTitle: "",
          suggestedMetaDescription: "",
          suggestedH1: "",
          keywordIdeas: [],
          rawText,
        });
      }

      const rawActions = Array.isArray(parsed.priorityActions)
        ? parsed.priorityActions
        : [];
      const priorityActions = rawActions
        .map((item) => {
          const obj = item as Record<string, unknown>;
          const pRaw = String(obj.priority || "MEDIUM").toUpperCase();
          const priority: "HIGH" | "MEDIUM" | "QUICK_WIN" =
            pRaw === "HIGH" || pRaw === "QUICK_WIN" ? pRaw : "MEDIUM";
          return {
            priority,
            title: String(obj.title || "").trim(),
            detail: String(obj.detail || "").trim(),
          };
        })
        .filter((a) => a.title && a.detail)
        .slice(0, 8);

      const keywordIdeas = Array.isArray(parsed.keywordIdeas)
        ? parsed.keywordIdeas
            .map((k) => String(k || "").trim())
            .filter(Boolean)
            .slice(0, 10)
        : [];

      return NextResponse.json<GeminiSeoAnalysisResponse>({
        model,
        summary: String(parsed.summary || "").trim(),
        priorityActions,
        suggestedTitle: String(parsed.suggestedTitle || "").trim(),
        suggestedMetaDescription: String(
          parsed.suggestedMetaDescription || ""
        ).trim(),
        suggestedH1: String(parsed.suggestedH1 || "").trim(),
        keywordIdeas,
      });
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : "Network error calling Gemini.";
    }
  }

  return NextResponse.json({ error: lastError }, { status: 502 });
}
