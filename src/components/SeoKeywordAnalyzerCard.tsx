"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Lightbulb,
  Loader2,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import type { SeoKeywordAnalysisResponse } from "@/app/api/seo/keywords/route";

interface Props {
  sitemapUrls: string[];
  defaultUrl?: string;
}

export function SeoKeywordAnalyzerCard({
  sitemapUrls,
  defaultUrl = "https://squeakykleaners.com.au/",
}: Props) {
  const [myPageUrl, setMyPageUrl] = useState(defaultUrl);
  const [competitorUrl, setCompetitorUrl] = useState("");
  const [targetKeywords, setTargetKeywords] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SeoKeywordAnalysisResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!myPageUrl.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/seo/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          myPageUrl: myPageUrl.trim(),
          competitorUrl: competitorUrl.trim() || undefined,
          targetKeywords: targetKeywords.trim() || undefined,
        }),
      });
      const data = (await res.json()) as SeoKeywordAnalysisResponse & {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Keyword analysis failed.");
      } else {
        setResult(data);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error during analysis."
      );
    } finally {
      setLoading(false);
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  }

  return (
    <div className="bg-white border border-teal-200 rounded-2xl p-5 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#0a6c7a]" />
            Keyword Scanner, Competitor Gap &amp; How-to-Use Analyzer
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Check what keywords are already on your page, compare against another
            site or paste keywords from Semrush/Ahrefs/Google, and get an AI
            placement guide on exactly how to use them.
          </p>
        </div>
      </div>

      <form onSubmit={handleAnalyze} className="space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              1. Your Squeaky Kleaners Page URL *
            </label>
            {sitemapUrls.length > 0 && (
              <select
                value={sitemapUrls.includes(myPageUrl) ? myPageUrl : ""}
                onChange={(e) => {
                  if (e.target.value) setMyPageUrl(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50"
              >
                <option value="">Quick-pick from your live Sitemap...</option>
                {sitemapUrls.slice(0, 60).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            )}
            <input
              type="url"
              required
              value={myPageUrl}
              onChange={(e) => setMyPageUrl(e.target.value)}
              placeholder="https://squeakykleaners.com.au/end-of-lease-cleaning/"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              2. Competitor / Other Site URL (Optional)
            </label>
            <input
              type="url"
              value={competitorUrl}
              onChange={(e) => setCompetitorUrl(e.target.value)}
              placeholder="https://competitor-site.com.au/end-of-lease-cleaning/"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
            <p className="text-[11px] text-slate-400">
              We&apos;ll extract their top keywords and highlight which ones are
              missing from your page.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            3. Paste Keywords to Analyze (Optional — comma or line separated)
          </label>
          <textarea
            rows={3}
            value={targetKeywords}
            onChange={(e) => setTargetKeywords(e.target.value)}
            placeholder={
              "end of lease cleaning sydney\nbond cleaning sydney guarantee\ncheap vacate cleaning sydney\ncarpet steam cleaning bankstown"
            }
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Checks Title, H1, H2/H3, Meta Description, and Body frequency + builds
            an AI placement plan.
          </span>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer transition disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning Keywords &amp; Building Plan...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                Scan Keywords &amp; Analyze How to Use
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5 pt-3 border-t border-slate-200">
          {/* 1. Keywords Currently Found on Your Page */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[#0a6c7a]" />
                Keywords Currently on Your Page ({result.myPage.wordCount} words)
              </h3>
              <span className="text-[11px] font-mono text-slate-500 truncate max-w-md">
                {result.myPage.url}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Top Multi-Word Phrases (2–3 Words)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.myPage.topPhraseKeywords.map((kw) => (
                    <span
                      key={kw.term}
                      title={`Appears ${kw.count}x (${kw.densityPct}%)${kw.inTitle ? " • In Title" : ""}${kw.inH1 ? " • In H1" : ""}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                        kw.inTitle || kw.inH1
                          ? "bg-teal-50 border-teal-300 text-teal-900"
                          : "bg-white border-slate-200 text-slate-700"
                      }`}
                    >
                      <span>{kw.term}</span>
                      <span className="text-[10px] font-bold opacity-70">
                        {kw.count}×
                      </span>
                    </span>
                  ))}
                  {result.myPage.topPhraseKeywords.length === 0 && (
                    <span className="text-xs text-slate-400">
                      No repeated multi-word phrases detected.
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Top Single Keywords
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.myPage.topSingleKeywords.map((kw) => (
                    <span
                      key={kw.term}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-slate-200 text-slate-700"
                    >
                      <span>{kw.term}</span>
                      <span className="text-[10px] text-slate-400 font-bold">
                        {kw.count}× ({kw.densityPct}%)
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Target & Competitor Keyword Placement Matrix */}
          {result.targetChecks.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#0a6c7a]" />
                Target &amp; Competitor Keyword Coverage Check (
                {result.targetChecks.length})
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Keyword</th>
                      <th className="px-3 py-2.5">Source</th>
                      <th className="px-3 py-2.5 text-center">Title</th>
                      <th className="px-3 py-2.5 text-center">H1</th>
                      <th className="px-3 py-2.5 text-center">H2/H3</th>
                      <th className="px-3 py-2.5 text-center">Meta</th>
                      <th className="px-3 py-2.5 text-right">Body</th>
                      <th className="px-3 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.targetChecks.map((row) => (
                      <tr key={row.keyword} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {row.keyword}
                        </td>
                        <td className="px-3 py-2 text-[10px] font-semibold uppercase text-slate-500">
                          {row.source === "COMPETITOR" ? "Other Site" : "Pasted"}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.inTitle ? "✅" : "—"}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.inH1 ? "✅" : "—"}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.inHeadings ? "✅" : "—"}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.inMeta ? "✅" : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {row.bodyCount}×
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.status === "STRONG"
                                ? "bg-emerald-100 text-emerald-800"
                                : row.status === "PARTIAL"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {row.status === "STRONG"
                              ? "Strong"
                              : row.status === "PARTIAL"
                                ? "Needs Placement"
                                : "Missing"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. AI "How to Use These Keywords" Playbook */}
          {result.aiWarning && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              {result.aiWarning}
            </div>
          )}

          {result.howToUsePlan && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  How to Use These Keywords on Your Page (AI Action Plan)
                </h3>
                <span className="text-[10px] font-mono text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                  {result.howToUsePlan.model}
                </span>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                {result.howToUsePlan.summary}
              </p>

              {/* Gemini-Verified True SEO Keywords on Your Page */}
              {result.howToUsePlan.detectedPageKeywords?.length > 0 && (
                <div className="bg-white border border-indigo-200/80 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase text-indigo-700">
                    Gemini Semantic Keywords Detected on Your Page
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.howToUsePlan.detectedPageKeywords.map((dk, idx) => (
                      <span
                        key={idx}
                        title={dk.strength}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          dk.role === "PRIMARY"
                            ? "bg-indigo-100 border-indigo-300 text-indigo-950"
                            : dk.role === "LOCAL"
                              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                              : "bg-slate-50 border-slate-200 text-slate-700"
                        }`}
                      >
                        <span>{dk.keyword}</span>
                        <span className="text-[9px] uppercase font-bold opacity-75">
                          {dk.role}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Ready-to-Copy On-Page Tags */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {[
                  {
                    key: "title",
                    label: "Recommended SEO Title",
                    val: result.howToUsePlan.recommendedTitle,
                  },
                  {
                    key: "h1",
                    label: "Recommended H1 Heading",
                    val: result.howToUsePlan.recommendedH1,
                  },
                  {
                    key: "meta",
                    label: "Recommended Meta Description",
                    val: result.howToUsePlan.recommendedMeta,
                  },
                ].map((box) => (
                  <div
                    key={box.key}
                    className="bg-white border border-indigo-200/80 rounded-xl p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase text-indigo-700">
                        {box.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(box.key, box.val)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-[#0a6c7a] cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        {copiedKey === box.key ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    <div className="font-semibold text-slate-900 leading-snug">
                      {box.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recommended H2s */}
              {result.howToUsePlan.recommendedH2s.length > 0 && (
                <div className="bg-white border border-indigo-200/80 rounded-xl p-3 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-indigo-700">
                    Suggested H2 Subheadings to Add
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-800">
                    {result.howToUsePlan.recommendedH2s.map((h2, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{h2}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Keyword-by-Keyword Placement Guide */}
              {result.howToUsePlan.placementGuide.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                    Exact Keyword Placement &amp; Natural Copy Examples
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {result.howToUsePlan.placementGuide.map((item, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-slate-200 rounded-xl p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0a6c7a]">
                            {item.keyword}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                                item.priority === "HIGH"
                                  ? "bg-rose-100 text-rose-800"
                                  : item.priority === "LOW"
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {item.priority}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                              {item.intent}
                            </span>
                          </div>
                        </div>
                        <div className="text-slate-600">
                          <strong>Where to use:</strong> {item.whereToPlace}
                        </div>
                        <div className="text-slate-800 italic bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                          &ldquo;{item.exampleUsage}&rdquo;
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* FAQ Ideas */}
              {result.howToUsePlan.faqIdeas.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-bold text-slate-900">
                    FAQ Ideas (Great for Featured Snippets &amp; Schema)
                  </div>
                  <div className="space-y-2">
                    {result.howToUsePlan.faqIdeas.map((faq, idx) => (
                      <div key={idx} className="text-xs">
                        <div className="font-semibold text-slate-900">
                          Q: {faq.question}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          A: {faq.answerTip}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
