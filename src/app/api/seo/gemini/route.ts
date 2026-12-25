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
  keywordIdeas: string[];
  rawText?: string;
}

interface SeoGeminiRequestBody {
  question?: string;
  siteUrl?: string | null;
  days?: number;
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

  const question =
    (body.question || "").trim() ||
    "Analyze our live Google Search Console data and website audit, and give specific, high-impact SEO improvements we should do next for Squeaky Kleaners in Greater Sydney.";

  const contextPayload = {
    business:
      "Squeaky Kleaners Pty Ltd (Greater Sydney, NSW, Australia) — End of Lease / Bond Cleaning, Carpet & Upholstery Steam Cleaning, Tile & Grout, Pressure Cleaning, Airbnb Cleaning, and Rubbish Removal.",
    siteUrl: body.siteUrl || "https://squeakykleaners.com.au/",
    daysWindow: body.days || 28,
    searchConsoleTotals: body.totals || null,
    topQueries: (body.topQueries || []).slice(0, 15),
    topPages: (body.topPages || []).slice(0, 12),
    livePageAudit: body.pageAudit || null,
  };

  const prompt = [
    "You are an expert Australian local SEO strategist helping Squeaky Kleaners grow organic Google rankings and leads across Greater Sydney, NSW.",
    "",
    `USER REQUEST: ${question}`,
    "",
    "LIVE CRM SEO CONTEXT (JSON):",
    JSON.stringify(contextPayload, null, 2),
    "",
    "Respond ONLY with valid JSON (no markdown fences) matching this exact structure:",
    "{",
    '  "summary": "2-3 concise sentences summarizing current SEO status and the biggest immediate opportunity.",',
    '  "priorityActions": [',
    '    { "priority": "HIGH" | "QUICK_WIN" | "MEDIUM", "title": "Short action title", "detail": "Concrete step referencing our real URLs, queries, or Sydney suburbs." }',
    "  ],",
    '  "suggestedTitle": "Optimized 50-60 char SEO title for the audited/main page",',
    '  "suggestedMetaDescription": "Optimized 130-155 char meta description with Sydney & CTA",',
    '  "keywordIdeas": ["5-8 high-intent Sydney local keyword ideas to target next"]',
    "}",
    "Provide 4 to 6 specific, practical priorityActions tailored to the data provided.",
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
            temperature: 0.4,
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
        keywordIdeas,
      });
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : "Network error calling Gemini.";
    }
  }

  return NextResponse.json({ error: lastError }, { status: 502 });
}
