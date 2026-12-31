import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export interface ExtractedKeyword {
  term: string;
  count: number;
  densityPct: number;
  inTitle: boolean;
  inH1: boolean;
  inHeadings: boolean;
}

export interface TargetKeywordCheck {
  keyword: string;
  inTitle: boolean;
  inH1: boolean;
  inHeadings: boolean;
  inMeta: boolean;
  bodyCount: number;
  status: "STRONG" | "PARTIAL" | "MISSING";
  source: "USER_INPUT" | "COMPETITOR";
}

export interface KeywordHowToUsePlan {
  model: string;
  summary: string;
  detectedPageKeywords: {
    keyword: string;
    role: "PRIMARY" | "SECONDARY" | "LOCAL";
    strength: string;
  }[];
  recommendedTitle: string;
  recommendedMeta: string;
  recommendedH1: string;
  recommendedH2s: string[];
  placementGuide: {
    keyword: string;
    priority: "HIGH" | "MEDIUM" | "LOW";
    intent: string;
    whereToPlace: string;
    exampleUsage: string;
  }[];
  faqIdeas: { question: string; answerTip: string }[];
}

export interface SeoKeywordAnalysisResponse {
  myPage: {
    url: string;
    title: string;
    metaDescription: string;
    h1: string;
    h2s: string[];
    wordCount: number;
    topSingleKeywords: ExtractedKeyword[];
    topPhraseKeywords: ExtractedKeyword[];
  };
  competitorPage: {
    url: string;
    title: string;
    h1: string;
    wordCount: number;
    topPhraseKeywords: ExtractedKeyword[];
    missingOnMyPage: string[];
  } | null;
  targetChecks: TargetKeywordCheck[];
  howToUsePlan: KeywordHowToUsePlan | null;
  aiWarning?: string;
  analyzedAt: string;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "your", "our", "are",
  "was", "were", "will", "have", "has", "had", "not", "but", "you", "all",
  "can", "her", "his", "one", "out", "day", "get", "use", "man", "new",
  "now", "way", "may", "say", "who", "its", "let", "put", "too", "old",
  "any", "same", "tell", "does", "set", "three", "want", "well", "also",
  "more", "than", "into", "over", "such", "only", "most", "very", "just",
  "when", "what", "which", "where", "there", "their", "they", "them", "then",
  "about", "after", "before", "being", "between", "both", "could", "each",
  "every", "first", "found", "great", "here", "home", "how", "including",
  "like", "make", "many", "much", "need", "next", "other", "page", "please",
  "read", "right", "should", "since", "some", "still", "take", "through",
  "time", "under", "using", "while", "within", "without", "would", "years",
  "per", "via", "com", "www", "http", "https", "html", "nbsp", "amp",
  "click", "view", "menu", "skip", "content", "privacy", "policy", "terms",
]);

function isSafePublicUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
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

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "));
}

interface ParsedPage {
  url: string;
  title: string;
  metaDescription: string;
  h1: string;
  h2s: string[];
  bodyText: string;
  wordCount: number;
  topSingleKeywords: ExtractedKeyword[];
  topPhraseKeywords: ExtractedKeyword[];
}

function countOccurrences(haystackLower: string, needleLower: string): number {
  const clean = needleLower.trim();
  if (!clean) return 0;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b${escaped}\\b`, "gi");
  const matches = haystackLower.match(re);
  return matches ? matches.length : 0;
}

async function fetchAndExtractPage(rawUrl: string): Promise<ParsedPage> {
  const parsed = isSafePublicUrl(rawUrl);
  if (!parsed) {
    throw new Error(`Invalid public URL: ${rawUrl}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const res = await fetch(parsed.toString(), {
    redirect: "follow",
    signal: controller.signal,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; SqueakyKleanersKeywordAnalyzer/1.0; +https://squeakykleaners.com.au)",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`Could not fetch ${parsed.hostname} (HTTP ${res.status}).`);
  }

  const html = await res.text();
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";

  const metaMatch =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i
    ) ||
    html.match(
      /<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i
    );
  const metaDescription = metaMatch ? decodeEntities(metaMatch[1]) : "";

  const h1Matches = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi));
  const h1 = h1Matches[0] ? stripTags(h1Matches[0][1]) : "";

  const h2Matches = Array.from(html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi));
  const h2s = h2Matches
    .map((m) => stripTags(m[1]))
    .filter((s) => s.length >= 2 && s.length <= 140)
    .slice(0, 25);

  const cleanedBodyHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ");
  const bodyText = stripTags(cleanedBodyHtml);

  const rawTokens = bodyText
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));

  const wordCount = rawTokens.length;
  const titleLower = title.toLowerCase();
  const h1Lower = h1.toLowerCase();
  const headingsLower = h2s.join(" ").toLowerCase();

  // 1-word keyword frequencies
  const unigrams = new Map<string, number>();
  for (const w of rawTokens) {
    if (STOP_WORDS.has(w)) continue;
    unigrams.set(w, (unigrams.get(w) || 0) + 1);
  }

  // 2-word and 3-word phrase frequencies
  const phrases = new Map<string, number>();
  for (let i = 0; i < rawTokens.length; i++) {
    const w1 = rawTokens[i];
    if (STOP_WORDS.has(w1)) continue;

    if (i + 1 < rawTokens.length) {
      const w2 = rawTokens[i + 1];
      if (!STOP_WORDS.has(w2) && w1 !== w2) {
        const bi = `${w1} ${w2}`;
        phrases.set(bi, (phrases.get(bi) || 0) + 1);
      }
    }
    if (i + 2 < rawTokens.length) {
      const w2 = rawTokens[i + 1];
      const w3 = rawTokens[i + 2];
      if (!STOP_WORDS.has(w3) && w1 !== w3) {
        const tri = `${w1} ${w2} ${w3}`;
        phrases.set(tri, (phrases.get(tri) || 0) + 1);
      }
    }
  }

  const toList = (
    map: Map<string, number>,
    minCount: number,
    limit: number
  ): ExtractedKeyword[] =>
    Array.from(map.entries())
      .filter(([, count]) => count >= minCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([term, count]) => ({
        term,
        count,
        densityPct:
          wordCount > 0 ? Number(((count / wordCount) * 100).toFixed(2)) : 0,
        inTitle: titleLower.includes(term),
        inH1: h1Lower.includes(term),
        inHeadings: headingsLower.includes(term),
      }));

  const topSingleKeywords = toList(unigrams, 2, 18);
  const topPhraseKeywords = toList(phrases, 2, 22);

  return {
    url: res.url || parsed.toString(),
    title,
    metaDescription,
    h1,
    h2s,
    bodyText,
    wordCount,
    topSingleKeywords,
    topPhraseKeywords,
  };
}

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

async function generateHowToUsePlan(params: {
  myPage: ParsedPage;
  competitorPage: ParsedPage | null;
  targetChecks: TargetKeywordCheck[];
}): Promise<{ plan: KeywordHowToUsePlan | null; warning?: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return {
      plan: null,
      warning: "GEMINI_API_KEY is not configured — showing live keyword scan without AI action plan.",
    };
  }

  const myExcerpt = params.myPage.bodyText.slice(0, 2400);
  const compExcerpt = params.competitorPage
    ? params.competitorPage.bodyText.slice(0, 1500)
    : "";

  const prompt = [
    `You are a Principal Australian Local SEO Strategist specializing in Greater Sydney cleaning services (Squeaky Kleaners Pty Ltd — squeakykleaners.com.au).`,
    `Perform a deep, accurate semantic keyword audit of the live page copy below, compare against the competitor page (if provided) and the user's pasted keywords, and deliver a concrete, zero-fluff "How to Use These Keywords" action plan.`,
    ``,
    `=== MY LIVE PAGE ===`,
    `URL: ${params.myPage.url}`,
    `Current Title: ${params.myPage.title || "(missing)"}`,
    `Current Meta Description: ${params.myPage.metaDescription || "(missing)"}`,
    `Current H1: ${params.myPage.h1 || "(missing)"}`,
    `Current H2/H3 Headings: ${params.myPage.h2s.slice(0, 16).join(" | ") || "(none)"}`,
    `Live Page Copy Excerpt:`,
    myExcerpt,
    ...(params.competitorPage
      ? [
          ``,
          `=== COMPETITOR / OTHER SITE PAGE ===`,
          `URL: ${params.competitorPage.url}`,
          `Competitor Title: ${params.competitorPage.title}`,
          `Competitor H1: ${params.competitorPage.h1}`,
          `Competitor Headings: ${params.competitorPage.h2s.slice(0, 12).join(" | ")}`,
          `Competitor Copy Excerpt:`,
          compExcerpt,
        ]
      : []),
    ``,
    `=== TARGET & COMPETITOR KEYWORDS CHECKED AGAINST MY PAGE ===`,
    params.targetChecks
      .slice(0, 25)
      .map(
        (t) =>
          `- "${t.keyword}" [${t.source} | ${t.status}] (Title:${t.inTitle ? "Y" : "N"}, H1:${t.inH1 ? "Y" : "N"}, H2:${t.inHeadings ? "Y" : "N"}, Meta:${t.inMeta ? "Y" : "N"}, Body:${t.bodyCount}x)`
      )
      .join("\n") || "(No pasted keywords — identify the highest-converting Sydney cleaning keywords missing from this page)",
    ``,
    `STRICT RULES:`,
    `- Ignore navigation/UI boilerplate words ("click here", "menu", "privacy policy", "get quote"). Focus ONLY on real Google search keywords Australian customers type.`,
    `- Keep recommendedTitle <= 60 characters and recommendedMeta <= 155 characters.`,
    `- For every important pasted or competitor keyword, give exact placement (Title, H1, specific H2, first 100 words, FAQ, image alt text, or internal link anchor) and a natural, ready-to-paste sentence written for Squeaky Kleaners Sydney.`,
    ``,
    `Return ONLY valid JSON matching this exact schema (no markdown fences):`,
    `{`,
    `  "summary": "2-3 sentence accurate diagnosis of what keywords this page currently ranks for and the #1 opportunity to outrank competitors in Sydney.",`,
    `  "detectedPageKeywords": [`,
    `    { "keyword": "real SEO keyword found on my page", "role": "PRIMARY | SECONDARY | LOCAL", "strength": "Strong (Title + H1 + Body) / Moderate (Body only) / Weak" }`,
    `  ],`,
    `  "recommendedTitle": "Optimized SEO Title <= 60 chars",`,
    `  "recommendedMeta": "Optimized Meta Description <= 155 chars with CTA",`,
    `  "recommendedH1": "Natural, high-converting H1 heading",`,
    `  "recommendedH2s": ["H2 suggestion 1", "H2 suggestion 2", "H2 suggestion 3", "H2 suggestion 4"],`,
    `  "placementGuide": [`,
    `    { "keyword": "exact keyword", "priority": "HIGH | MEDIUM | LOW", "intent": "Transactional / Local Sydney / Commercial / Informational", "whereToPlace": "Exact placement on page", "exampleUsage": "Ready-to-paste natural copy for Squeaky Kleaners Sydney" }`,
    `  ],`,
    `  "faqIdeas": [`,
    `    { "question": "Customer FAQ using target keyword?", "answerTip": "Concise 1-2 sentence answer ready for FAQ schema" }`,
    `  ]`,
    `}`,
  ].join("\n");

  const models = Array.from(
    new Set([
      ...(process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL.trim()] : []),
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
    ])
  );

  for (const model of models) {
    try {
      const aiController = new AbortController();
      const aiTimer = setTimeout(() => aiController.abort(), 14000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: aiController.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: 2048,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      clearTimeout(aiTimer);
      if (!res.ok) continue;
      const payload = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const rawText =
        payload.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("\n") || "";
      const json = extractJsonBlock(rawText);
      if (!json) continue;

      return {
        plan: {
          model,
          summary: String(json.summary || ""),
          detectedPageKeywords: Array.isArray(json.detectedPageKeywords)
            ? json.detectedPageKeywords
                .map((item) => {
                  const obj = item as Record<string, unknown>;
                  const r = String(obj.role || "SECONDARY").toUpperCase();
                  return {
                    keyword: String(obj.keyword || ""),
                    role: (r === "PRIMARY" || r === "LOCAL" ? r : "SECONDARY") as
                      | "PRIMARY"
                      | "SECONDARY"
                      | "LOCAL",
                    strength: String(obj.strength || ""),
                  };
                })
                .filter((x) => x.keyword)
                .slice(0, 14)
            : [],
          recommendedTitle: String(json.recommendedTitle || ""),
          recommendedMeta: String(json.recommendedMeta || ""),
          recommendedH1: String(json.recommendedH1 || ""),
          recommendedH2s: Array.isArray(json.recommendedH2s)
            ? json.recommendedH2s.map(String).filter(Boolean).slice(0, 8)
            : [],
          placementGuide: Array.isArray(json.placementGuide)
            ? json.placementGuide
                .map((item) => {
                  const obj = item as Record<string, unknown>;
                  const pr = String(obj.priority || "MEDIUM").toUpperCase();
                  return {
                    keyword: String(obj.keyword || ""),
                    priority: (pr === "HIGH" || pr === "LOW" ? pr : "MEDIUM") as
                      | "HIGH"
                      | "MEDIUM"
                      | "LOW",
                    intent: String(obj.intent || "Local / Commercial"),
                    whereToPlace: String(obj.whereToPlace || ""),
                    exampleUsage: String(obj.exampleUsage || ""),
                  };
                })
                .filter((x) => x.keyword)
                .slice(0, 15)
            : [],
          faqIdeas: Array.isArray(json.faqIdeas)
            ? json.faqIdeas
                .map((item) => {
                  const obj = item as Record<string, unknown>;
                  return {
                    question: String(obj.question || ""),
                    answerTip: String(obj.answerTip || ""),
                  };
                })
                .filter((x) => x.question)
                .slice(0, 6)
            : [],
        },
      };
    } catch {
      continue;
    }
  }

  return {
    plan: null,
    warning: "AI advisor was temporarily busy — live keyword scan completed.",
  };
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

  try {
    const body = (await request.json()) as {
      myPageUrl?: string;
      competitorUrl?: string;
      targetKeywords?: string;
    };

    const myPageUrl = (
      body.myPageUrl || "https://squeakykleaners.com.au/"
    ).trim();
    const competitorUrl = (body.competitorUrl || "").trim();
    const rawKeywords = (body.targetKeywords || "").trim();

    const [myPage, competitorPage] = await Promise.all([
      fetchAndExtractPage(myPageUrl),
      competitorUrl
        ? fetchAndExtractPage(competitorUrl).catch(() => null)
        : Promise.resolve(null),
    ]);

    // Parse user-pasted keywords (newline or comma separated)
    const userKeywords = Array.from(
      new Set(
        rawKeywords
          .split(/[\n,;]+/)
          .map((k) => k.trim())
          .filter((k) => k.length >= 2 && k.length <= 90)
      )
    ).slice(0, 30);

    const myBodyLower = myPage.bodyText.toLowerCase();
    const myTitleLower = myPage.title.toLowerCase();
    const myH1Lower = myPage.h1.toLowerCase();
    const myHeadingsLower = myPage.h2s.join(" ").toLowerCase();
    const myMetaLower = myPage.metaDescription.toLowerCase();

    const evaluateKeyword = (
      kw: string,
      source: "USER_INPUT" | "COMPETITOR"
    ): TargetKeywordCheck => {
      const lower = kw.toLowerCase();
      const inTitle = myTitleLower.includes(lower);
      const inH1 = myH1Lower.includes(lower);
      const inHeadings = myHeadingsLower.includes(lower);
      const inMeta = myMetaLower.includes(lower);
      const bodyCount = countOccurrences(myBodyLower, lower);
      const placements = [inTitle, inH1, inHeadings, inMeta].filter(Boolean).length;
      const status: "STRONG" | "PARTIAL" | "MISSING" =
        bodyCount === 0 && placements === 0
          ? "MISSING"
          : (inTitle || inH1) && bodyCount >= 2
            ? "STRONG"
            : "PARTIAL";
      return {
        keyword: kw,
        inTitle,
        inH1,
        inHeadings,
        inMeta,
        bodyCount,
        status,
        source,
      };
    };

    const targetChecks: TargetKeywordCheck[] = userKeywords.map((k) =>
      evaluateKeyword(k, "USER_INPUT")
    );

    const missingOnMyPage: string[] = [];
    if (competitorPage) {
      const existingSet = new Set(userKeywords.map((k) => k.toLowerCase()));
      for (const ck of competitorPage.topPhraseKeywords.slice(0, 15)) {
        const bodyCount = countOccurrences(myBodyLower, ck.term);
        if (bodyCount === 0) {
          missingOnMyPage.push(ck.term);
        }
        if (!existingSet.has(ck.term.toLowerCase()) && targetChecks.length < 30) {
          existingSet.add(ck.term.toLowerCase());
          targetChecks.push(evaluateKeyword(ck.term, "COMPETITOR"));
        }
      }
    }

    const ai = await generateHowToUsePlan({
      myPage,
      competitorPage,
      targetChecks,
    });

    const response: SeoKeywordAnalysisResponse = {
      myPage: {
        url: myPage.url,
        title: myPage.title,
        metaDescription: myPage.metaDescription,
        h1: myPage.h1,
        h2s: myPage.h2s,
        wordCount: myPage.wordCount,
        topSingleKeywords: myPage.topSingleKeywords,
        topPhraseKeywords: myPage.topPhraseKeywords,
      },
      competitorPage: competitorPage
        ? {
            url: competitorPage.url,
            title: competitorPage.title,
            h1: competitorPage.h1,
            wordCount: competitorPage.wordCount,
            topPhraseKeywords: competitorPage.topPhraseKeywords,
            missingOnMyPage,
          }
        : null,
      targetChecks,
      howToUsePlan: ai.plan,
      aiWarning: ai.warning,
      analyzedAt: new Date().toISOString(),
    };

    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not complete keyword analysis.",
      },
      { status: 500 }
    );
  }
}
