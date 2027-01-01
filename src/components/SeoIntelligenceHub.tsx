"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { GscAnalyticsResponse } from "@/lib/google-search-console";
import type { SeoPageAuditResult } from "@/app/api/seo/audit/route";
import type { GeminiSeoAnalysisResponse } from "@/app/api/seo/gemini/route";
import type { SavedSeoRecord } from "@/app/api/seo/records/route";
import { ConfirmModal } from "@/components/ConfirmModal";
import { SeoKeywordAnalyzerCard } from "@/components/SeoKeywordAnalyzerCard";
import {
  AlertCircle,
  BarChart3,
  Bot,
  CheckCircle2,
  ExternalLink,
  Eye,
  Gauge,
  Globe,
  History,
  Lightbulb,
  Link2,
  MousePointerClick,
  Percent,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from "lucide-react";

const SEO_CHECKLIST_ITEMS = [
  {
    id: "suburb_pages",
    title: "Sydney Suburb Landing Pages",
    desc: "Ensure dedicated pages for high-demand suburbs (Bankstown, Parramatta, Inner West, Eastern Suburbs, North Shore) link directly to the Instant Quote Calculator.",
  },
  {
    id: "gbp_weekly",
    title: "Google Business Profile Freshness",
    desc: "Upload 3–5 real before/after cleaning photos and respond to every Google review weekly to boost Sydney Map Pack rankings.",
  },
  {
    id: "schema_markup",
    title: "LocalBusiness & Service Schema (JSON-LD)",
    desc: "Keep CleaningService / LocalBusiness structured data, ABN, phone, opening hours, and FAQ schema valid on core service pages.",
  },
  {
    id: "cwv_speed",
    title: "Mobile Core Web Vitals & WebP Images",
    desc: "Compress hero & gallery photos to WebP (< 150 KB) and keep mobile LCP under 2.5s on PageSpeed Insights.",
  },
  {
    id: "internal_links",
    title: "Internal Linking & Anchor Text",
    desc: "Link blog posts and suburb pages back to End of Lease, Carpet & Upholstery, and Rubbish Removal pages with descriptive anchor text.",
  },
  {
    id: "sitemap_indexing",
    title: "XML Sitemap & Crawl Coverage",
    desc: "Verify sitemap.xml is submitted in Search Console and resolve any 'Crawled - currently not indexed' or 404 URLs.",
  },
] as const;

const CHECKLIST_STORAGE_KEY = "sk_seo_checklist_v1";

const DEFAULT_AUDIT_URLS = [
  "https://squeakykleaners.com.au/",
  "https://squeakykleaners.com.au/services-2/carpet-upholstery/",
  "https://squeakykleaners.com.au/end-of-lease-cleaning/",
  "https://squeakykleaners.com.au/rubbish-removal/",
  "https://squeakykleaners.com.au/contact/",
];

export function SeoIntelligenceHub({
  returnPath,
}: {
  returnPath: "/seo" | "/analytics?tab=seo" | "/designer" | "/analytics";
}) {
  const [days, setDays] = useState<7 | 28 | 90>(28);
  const [selectedSite, setSelectedSite] = useState<string>("");
  const [data, setData] = useState<GscAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [netErr, setNetErr] = useState<string | null>(null);
  const [querySearch, setQuerySearch] = useState("");

  // Live Sitemap URLs state (fetched directly from sitemap_index.xml / sitemap.xml)
  const [sitemapUrls, setSitemapUrls] = useState<string[]>([]);
  const [sitemapLoading, setSitemapLoading] = useState(false);
  const [sitemapSource, setSitemapSource] = useState<string | null>(null);
  const [sitemapErr, setSitemapErr] = useState<string | null>(null);

  // Live Site Page Auditor + SERP Snippet Preview Simulator state
  const [auditUrl, setAuditUrl] = useState(DEFAULT_AUDIT_URLS[0]);
  const [auditing, setAuditing] = useState(false);
  const [auditErr, setAuditErr] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<SeoPageAuditResult | null>(
    null
  );

  // Gemini AI SEO Advisor state
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<GeminiSeoAnalysisResponse | null>(
    null
  );

  // Page-specific Gemini Deep Audit state (inside Live Page SEO Auditor card)
  const [pageAiLoading, setPageAiLoading] = useState(false);
  const [pageAiErr, setPageAiErr] = useState<string | null>(null);
  const [pageAiResult, setPageAiResult] =
    useState<GeminiSeoAnalysisResponse | null>(null);

  // Saved SEO Audit & Gemini History (D1)
  const [savedRecords, setSavedRecords] = useState<SavedSeoRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [confirmDeleteSeo, setConfirmDeleteSeo] = useState<{
    mode: "single" | "all";
    id?: string;
    label?: string;
  } | null>(null);
  const [serpTitle, setSerpTitle] = useState(
    "End of Lease & Carpet Cleaning Sydney | Squeaky Kleaners"
  );
  const [serpSlug, setSerpSlug] = useState("services/carpet-upholstery/");
  const [serpDesc, setSerpDesc] = useState(
    "100% Bond-Back Guarantee across Greater Sydney. Instant online quote, eco-friendly steam cleaning & 72-hour re-clean warranty. Book online today!"
  );

  // Interactive SEO Checklist state (persisted in localStorage)
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setCheckedIds(parsed.filter((x): x is string => typeof x === "string"));
          }
        }
      } catch {
        // ignore
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const toggleChecklist = (id: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const fetchGsc = useCallback(
    async (selectedDays: 7 | 28 | 90, siteOverride?: string) => {
      const qs = new URLSearchParams({ days: String(selectedDays) });
      if (siteOverride) qs.set("siteUrl", siteOverride);
      const res = await fetch(`/api/gsc/data?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        return {
          ok: false as const,
          error: `Could not load Search Console data (HTTP ${res.status}).`,
        };
      }
      const json = (await res.json()) as GscAnalyticsResponse;
      return { ok: true as const, data: json };
    },
    []
  );

  const loadData = useCallback(
    async (selectedDays: 7 | 28 | 90, siteOverride?: string) => {
      setLoading(true);
      setNetErr(null);
      try {
        const result = await fetchGsc(selectedDays, siteOverride);
        if (!result.ok) {
          setNetErr(result.error);
        } else {
          setData(result.data);
        }
      } catch {
        setNetErr("Network error while loading Google Search Console data.");
      } finally {
        setLoading(false);
      }
    },
    [fetchGsc]
  );

  useEffect(() => {
    let active = true;
    fetchGsc(days, selectedSite || undefined)
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setNetErr(result.error);
        } else {
          setNetErr(null);
          setData(result.data);
        }
      })
      .catch(() => {
        if (active) {
          setNetErr("Network error while loading Google Search Console data.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days, selectedSite, fetchGsc]);

  const importLiveSitemap = useCallback(async (siteOverride?: string) => {
    setSitemapLoading(true);
    setSitemapErr(null);
    try {
      const qs = siteOverride
        ? `?site=${encodeURIComponent(siteOverride)}`
        : "";
      const res = await fetch(`/api/seo/sitemap${qs}`, { cache: "no-store" });
      const json = (await res.json()) as {
        ok?: boolean;
        urls?: string[];
        sitemapUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.urls) {
        setSitemapErr(json.error || "Could not import live sitemap.");
      } else {
        setSitemapUrls(json.urls);
        setSitemapSource(json.sitemapUrl || null);
        if (json.urls.length > 0) {
          setAuditUrl(json.urls[0]);
        }
      }
    } catch {
      setSitemapErr("Network error while importing sitemap.");
    } finally {
      setSitemapLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const siteParam = selectedSite || data?.siteUrl || "";
    const qs = siteParam ? `?site=${encodeURIComponent(siteParam)}` : "";
    fetch(`/api/seo/sitemap${qs}`, { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ urls?: string[]; sitemapUrl?: string }>)
          : null
      )
      .then((json) => {
        if (active && json?.urls && json.urls.length > 0) {
          setSitemapUrls(json.urls);
          setSitemapSource(json.sitemapUrl || null);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [selectedSite, data?.siteUrl]);

  // Prefer fresh Live Sitemap URLs when imported so old deleted/stale URLs don't clutter the list
  const auditCandidateUrls = useMemo(() => {
    if (sitemapUrls.length > 0) {
      return sitemapUrls;
    }
    const urls: string[] = [];
    for (const p of data?.topPages || []) {
      if (p.key && /^https?:\/\//i.test(p.key)) urls.push(p.key);
    }
    for (const s of data?.availableSites || []) {
      if (/^https?:\/\//i.test(s)) urls.push(s);
      else if (s.startsWith("sc-domain:")) {
        urls.push(`https://${s.replace(/^sc-domain:/, "")}/`);
      }
    }
    for (const u of DEFAULT_AUDIT_URLS) urls.push(u);
    return Array.from(new Set(urls));
  }, [sitemapUrls, data]);

  const loadSavedRecords = useCallback(async () => {
    setLoadingRecords(true);
    try {
      const res = await fetch("/api/seo/records", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { records?: SavedSeoRecord[] };
        setSavedRecords(json.records || []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/seo/records", { cache: "no-store" })
      .then((res) =>
        res.ok ? (res.json() as Promise<{ records?: SavedSeoRecord[] }>) : null
      )
      .then((json) => {
        if (active && json?.records) setSavedRecords(json.records);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, []);

  const saveSeoRecord = useCallback(
    async (record: {
      recordType: "PAGE_AUDIT" | "GEMINI_ADVISOR";
      targetUrl: string;
      score?: number | null;
      summary: string;
      payload: unknown;
    }) => {
      try {
        const res = await fetch("/api/seo/records", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        });
        if (res.ok) {
          const json = (await res.json()) as { record?: SavedSeoRecord };
          if (json.record) {
            setSavedRecords((prev) => [json.record!, ...prev].slice(0, 40));
          }
        }
      } catch {
        // non-fatal
      }
    },
    []
  );

  const deleteSeoRecord = async (id: string) => {
    setDeletingRecordId(id);
    try {
      const res = await fetch(
        `/api/seo/records?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setSavedRecords((prev) => prev.filter((r) => r.id !== id));
        if (expandedRecordId === id) setExpandedRecordId(null);
      }
    } finally {
      setDeletingRecordId(null);
    }
  };

  const clearAllSeoRecords = async () => {
    setDeletingRecordId("__ALL__");
    try {
      const res = await fetch("/api/seo/records?all=1", { method: "DELETE" });
      if (res.ok) {
        setSavedRecords([]);
        setExpandedRecordId(null);
      }
    } finally {
      setDeletingRecordId(null);
    }
  };

  const runLiveAudit = useCallback(
    async (targetUrl: string, withGemini = false) => {
      setAuditing(true);
      setAuditErr(null);
      setPageAiErr(null);
      setPageAiResult(null);
      setAuditUrl(targetUrl);
      try {
        const res = await fetch(
          `/api/seo/audit?url=${encodeURIComponent(targetUrl)}`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as SeoPageAuditResult & {
          error?: string;
        };
        if (!res.ok || json.error) {
          setAuditErr(json.error || `Audit failed (HTTP ${res.status}).`);
          setAuditResult(null);
          return;
        }
        setAuditResult(json);
        if (json.title) setSerpTitle(json.title);
        if (json.metaDescription) setSerpDesc(json.metaDescription);
        try {
          const parsed = new URL(json.finalUrl || targetUrl);
          setSerpSlug(parsed.pathname.replace(/^\/+/, ""));
        } catch {
          // ignore
        }

        if (!withGemini) {
          void saveSeoRecord({
            recordType: "PAGE_AUDIT",
            targetUrl: json.finalUrl || targetUrl,
            score: json.score,
            summary: `Score ${json.score}/100 • Title (${json.title.length}c) • Meta (${json.metaDescription.length}c) • H1: ${json.h1Count}`,
            payload: { audit: json },
          });
          return;
        }

        // Automatically run Gemini Deep Page Audit on this freshly scanned page
        setPageAiLoading(true);
        try {
          const gRes = await fetch("/api/seo/gemini", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "page_audit",
              siteUrl: data?.siteUrl || json.finalUrl,
              days,
              startDate: data?.startDate || null,
              endDate: data?.endDate || null,
              gscConnected: Boolean(data?.connected),
              totals: data?.connected ? data.totals : null,
              topQueries: data?.connected ? data.topQueries : [],
              topPages: data?.connected ? data.topPages : [],
              pageAudit: json,
            }),
          });
          const gJson = (await gRes.json()) as GeminiSeoAnalysisResponse & {
            error?: string;
          };
          if (!gRes.ok || gJson.error) {
            setPageAiErr(
              gJson.error || `Gemini page analysis failed (HTTP ${gRes.status}).`
            );
          } else {
            setPageAiResult(gJson);
            void saveSeoRecord({
              recordType: "PAGE_AUDIT",
              targetUrl: json.finalUrl || targetUrl,
              score: json.score,
              summary: gJson.summary || `Score ${json.score}/100 (Gemini Audit)`,
              payload: { audit: json, gemini: gJson },
            });
          }
        } catch {
          setPageAiErr("Network error while running Gemini page analysis.");
        } finally {
          setPageAiLoading(false);
        }
      } catch {
        setAuditErr("Network error while auditing live page.");
        setAuditResult(null);
      } finally {
        setAuditing(false);
      }
    },
    [data, days, saveSeoRecord]
  );

  const handleCyclePrevSite = () => {
    if (auditCandidateUrls.length === 0) return;
    const currentPos = Math.max(0, auditCandidateUrls.indexOf(auditUrl));
    const prevIdx =
      (currentPos - 1 + auditCandidateUrls.length) % auditCandidateUrls.length;
    void runLiveAudit(auditCandidateUrls[prevIdx], false);
  };

  const handleCycleNextSite = () => {
    if (auditCandidateUrls.length === 0) return;
    const currentPos = Math.max(0, auditCandidateUrls.indexOf(auditUrl));
    const nextIdx = (currentPos + 1) % auditCandidateUrls.length;
    void runLiveAudit(auditCandidateUrls[nextIdx], false);
  };

  const runGeminiOnCurrentPage = useCallback(async () => {
    if (!auditResult) {
      await runLiveAudit(auditUrl, true);
      return;
    }
    setPageAiLoading(true);
    setPageAiErr(null);
    try {
      const gRes = await fetch("/api/seo/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "page_audit",
          siteUrl: data?.siteUrl || auditResult.finalUrl,
          days,
          startDate: data?.startDate || null,
          endDate: data?.endDate || null,
          gscConnected: Boolean(data?.connected),
          totals: data?.connected ? data.totals : null,
          topQueries: data?.connected ? data.topQueries : [],
          topPages: data?.connected ? data.topPages : [],
          pageAudit: auditResult,
        }),
      });
      const gJson = (await gRes.json()) as GeminiSeoAnalysisResponse & {
        error?: string;
      };
      if (!gRes.ok || gJson.error) {
        setPageAiErr(
          gJson.error || `Gemini page analysis failed (HTTP ${gRes.status}).`
        );
      } else {
        setPageAiResult(gJson);
        void saveSeoRecord({
          recordType: "PAGE_AUDIT",
          targetUrl: auditResult.finalUrl,
          score: auditResult.score,
          summary: gJson.summary || `Score ${auditResult.score}/100 (Gemini)`,
          payload: { audit: auditResult, gemini: gJson },
        });
      }
    } catch {
      setPageAiErr("Network error while running Gemini page analysis.");
    } finally {
      setPageAiLoading(false);
    }
  }, [auditResult, auditUrl, data, days, runLiveAudit, saveSeoRecord]);

  const runGeminiSeoAnalysis = useCallback(
    async (customPrompt?: string) => {
      setAiLoading(true);
      setAiErr(null);
      try {
        const res = await fetch("/api/seo/gemini", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "advisor",
            question: (customPrompt ?? aiQuestion).trim(),
            siteUrl: data?.siteUrl || auditUrl,
            days,
            startDate: data?.startDate || null,
            endDate: data?.endDate || null,
            gscConnected: Boolean(data?.connected),
            totals: data?.connected ? data.totals : null,
            topQueries: data?.connected ? data.topQueries : [],
            topPages: data?.connected ? data.topPages : [],
            pageAudit: auditResult || null,
          }),
        });
        const json = (await res.json()) as GeminiSeoAnalysisResponse & {
          error?: string;
        };
        if (!res.ok || json.error) {
          setAiErr(json.error || `Gemini analysis failed (HTTP ${res.status}).`);
        } else {
          setAiResult(json);
          void saveSeoRecord({
            recordType: "GEMINI_ADVISOR",
            targetUrl: data?.siteUrl || auditUrl,
            score: auditResult?.score ?? null,
            summary: json.summary || "Gemini SEO Advisor Analysis",
            payload: {
              question: (customPrompt ?? aiQuestion).trim(),
              gemini: json,
            },
          });
        }
      } catch {
        setAiErr("Network error while contacting Gemini AI.");
      } finally {
        setAiLoading(false);
      }
    },
    [aiQuestion, auditResult, auditUrl, data, days, saveSeoRecord]
  );

  // Live SEO Quick-Win Suggestions derived from Search Console queries & pages
  const seoInsights = useMemo(() => {
    const queries = data?.topQueries || [];
    const pages = data?.topPages || [];

    // 1. Striking-distance keywords (Positions 4 to 15 with impressions)
    const strikingDistance = queries
      .filter((q) => q.position >= 4 && q.position <= 15 && q.impressions >= 10)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 6);

    // 2. Low-CTR / High-Impression queries (Impressions >= 25, CTR < 3%)
    const lowCtrQueries = queries
      .filter((q) => q.impressions >= 25 && q.ctr < 3)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 6);

    // 3. Top 3 Winners to protect
    const topWinners = queries
      .filter((q) => q.position > 0 && q.position < 4)
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 5);

    // 4. Pages needing better CTR (Impressions >= 30, CTR < 2.5%)
    const lowCtrPages = pages
      .filter((p) => p.impressions >= 30 && p.ctr < 2.5)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 5);

    return { strikingDistance, lowCtrQueries, topWinners, lowCtrPages };
  }, [data]);

  const filteredQueries = useMemo(() => {
    const all = data?.topQueries || [];
    const q = querySearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter((row) => row.key.toLowerCase().includes(q));
  }, [data, querySearch]);

  const maxDailyClicks = Math.max(
    1,
    ...(data?.daily || []).map((d) => d.clicks)
  );

  const titleLen = serpTitle.trim().length;
  const descLen = serpDesc.trim().length;
  const titleHealth =
    titleLen >= 30 && titleLen <= 60
      ? { label: "Optimal", cls: "text-emerald-700 bg-emerald-50 border-emerald-200" }
      : titleLen > 60
        ? { label: "Too Long (may truncate)", cls: "text-amber-800 bg-amber-50 border-amber-200" }
        : { label: "Too Short", cls: "text-rose-700 bg-rose-50 border-rose-200" };
  const descHealth =
    descLen >= 115 && descLen <= 160
      ? { label: "Optimal", cls: "text-emerald-700 bg-emerald-50 border-emerald-200" }
      : descLen > 160
        ? { label: "Too Long (may truncate)", cls: "text-amber-800 bg-amber-50 border-amber-200" }
        : { label: "Short — add CTA", cls: "text-amber-800 bg-amber-50 border-amber-200" };

  return (
    <div className="space-y-6">
      {/* 1. Google Search Console Live Performance Card */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
              <Search className="w-4 h-4 text-[#0a6c7a]" />
              Google Search Console Performance
              {data?.connected && data.siteUrl && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                  {data.siteUrl}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {data?.connected && data.startDate
                ? `Live organic Google Search metrics (${data.startDate} to ${data.endDate})`
                : "Connect Google Search Console for live organic clicks, impressions, CTR, rankings, and keyword opportunities."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.connected &&
              (data.availableSites || []).length > 1 && (
                <select
                  aria-label="Select Search Console property"
                  value={selectedSite || data.siteUrl || ""}
                  onChange={(e) => setSelectedSite(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  {(data.availableSites || []).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            {data?.connected && (
              <>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  {([7, 28, 90] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDays(d)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                        days === d
                          ? "bg-[#0a6c7a] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void loadData(days, selectedSite || undefined)
                  }
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </>
            )}
            <a
              href="https://search.google.com/search-console"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] text-xs font-semibold"
            >
              Open GSC
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {netErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {netErr}
            </div>
          )}

          {loading && !data ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-xl bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : !data?.connected || data?.error ? (
            <div
              className={`rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                data?.error
                  ? "bg-amber-50 border-amber-200"
                  : "bg-[#f3f8f8] border-[#cde0e3]"
              }`}
            >
              <div className="space-y-1.5">
                <div
                  className={`text-sm font-bold ${
                    data?.error ? "text-amber-950" : "text-[#07222b]"
                  }`}
                >
                  {data?.error
                    ? "Google Search Console Needs Reconnection"
                    : "Connect Google Search Console"}
                </div>
                <p
                  className={`text-xs max-w-2xl leading-relaxed ${
                    data?.error ? "text-amber-900" : "text-slate-600"
                  }`}
                >
                  {data?.error ||
                    "Authorize your Google Search Console account once to unlock live organic clicks, impressions, keyword rankings, striking-distance SEO suggestions, and page CTR diagnostics directly inside the CRM."}
                </p>
                {data?.redirectUri && (
                  <div className="text-[11px] text-slate-500 font-mono">
                    Authorized Redirect URI:{" "}
                    <span className="text-[#0a6c7a] font-semibold">
                      {data.redirectUri}
                    </span>
                  </div>
                )}
              </div>
              {data?.configured && (
                <a
                  href={`/api/gsc/connect?next=${encodeURIComponent(returnPath)}`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shrink-0 transition"
                >
                  <Link2 className="w-4 h-4" />
                  {data?.error
                    ? "Reconnect Google Search Console"
                    : "Connect Google Search Console"}
                </a>
              )}
            </div>
          ) : (
            <>
              {/* 4 Live KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 crm-stagger">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 crm-card-lift">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Total Clicks</span>
                    <MousePointerClick className="w-4 h-4 text-[#0a6c7a]" />
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
                    {(data.totals?.clicks ?? 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Last {days} days
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 crm-card-lift">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Impressions</span>
                    <Eye className="w-4 h-4 text-sky-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
                    {(data.totals?.impressions ?? 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Google Search views
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 crm-card-lift">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Average CTR</span>
                    <Percent className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-emerald-700 mt-1.5">
                    {(data.totals?.ctr ?? 0).toFixed(2)}%
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Click-through rate
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 crm-card-lift">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Avg Position</span>
                    <TrendingUp className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
                    #{(data.totals?.position ?? 0).toFixed(1)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Lower is higher rank
                  </div>
                </div>
              </div>

              {/* Daily Clicks Trend Bar Chart */}
              {(data.daily || []).length > 0 && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-[#0a6c7a]" />
                      Daily Organic Clicks Trend ({data.daily!.length} days)
                    </span>
                    <span className="text-slate-400">
                      Peak: {maxDailyClicks} clicks/day
                    </span>
                  </div>
                  <div className="flex items-end gap-1 h-28 pt-2">
                    {data.daily!.map((pt) => {
                      const pct = Math.max(
                        6,
                        Math.round((pt.clicks / maxDailyClicks) * 100)
                      );
                      return (
                        <div
                          key={pt.key}
                          title={`${pt.key}: ${pt.clicks} clicks • ${pt.impressions} impressions • Avg Pos #${pt.position.toFixed(1)}`}
                          className="flex-1 bg-[#0a6c7a]/85 hover:bg-[#f5b841] rounded-t transition-colors"
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Top Queries & Top Pages Side-by-Side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Top Search Queries ({filteredQueries.length})
                    </span>
                    <input
                      type="text"
                      value={querySearch}
                      onChange={(e) => setQuerySearch(e.target.value)}
                      placeholder="Filter keywords..."
                      className="px-2.5 py-1 text-[11px] bg-white border border-slate-200 rounded-lg w-40"
                    />
                  </div>
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white border-b border-slate-100 text-[10px] uppercase text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Query</th>
                          <th className="px-3 py-2 text-right">Clicks</th>
                          <th className="px-3 py-2 text-right">Impr.</th>
                          <th className="px-3 py-2 text-right">CTR</th>
                          <th className="px-3 py-2 text-right">Pos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredQueries.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-3 py-6 text-center text-slate-400"
                            >
                              No matching search queries in this date range.
                            </td>
                          </tr>
                        ) : (
                          filteredQueries.map((row) => (
                            <tr key={row.key} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-medium text-slate-800 max-w-[200px] truncate">
                                {row.key}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-[#0a6c7a]">
                                {row.clicks}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                {row.impressions}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                {row.ctr.toFixed(1)}%
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-slate-600">
                                {row.position.toFixed(1)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    Top Landing Pages ({(data.topPages || []).length})
                  </div>
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-white border-b border-slate-100 text-[10px] uppercase text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Page URL</th>
                          <th className="px-3 py-2 text-right">Clicks</th>
                          <th className="px-3 py-2 text-right">Impr.</th>
                          <th className="px-3 py-2 text-right">CTR</th>
                          <th className="px-3 py-2 text-right">Pos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(data.topPages || []).length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-3 py-6 text-center text-slate-400"
                            >
                              No landing page data in this date range.
                            </td>
                          </tr>
                        ) : (
                          (data.topPages || []).map((row) => (
                            <tr key={row.key} className="hover:bg-slate-50">
                              <td className="px-3 py-2 max-w-[210px] truncate">
                                <a
                                  href={row.key}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#0a6c7a] hover:underline font-medium"
                                >
                                  {row.key.replace(/^https?:\/\/[^/]+/, "") || "/"}
                                </a>
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-[#0a6c7a]">
                                {row.clicks}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                {row.impressions}
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">
                                {row.ctr.toFixed(1)}%
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-slate-600">
                                {row.position.toFixed(1)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 2. Gemini AI SEO Advisor (Live GSC + Audited Page Intelligence) */}
      <div className="bg-white border border-[#cde0e3] rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a6c7a] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#f5b841]" />
              Gemini AI SEO Advisor
              {aiResult?.model && (
                <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-mono text-[#f5b841]">
                  {aiResult.model}
                </span>
              )}
            </h2>
            <p className="text-xs text-[#cdeaf0]/85 mt-0.5">
              Analyzes your live Google Search Console rankings &amp; audited
              page to recommend exact SEO improvements for Greater Sydney.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() =>
              void runGeminiSeoAnalysis(
                "Analyze our live Google Search Console metrics and audited page, and list the top highest-impact SEO improvements we should do right now."
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#f5b841] hover:bg-[#eab034] disabled:opacity-60 text-[#07222b] text-xs font-extrabold cursor-pointer shadow-xs shrink-0"
          >
            <Sparkles
              className={`w-3.5 h-3.5 ${aiLoading ? "animate-spin" : ""}`}
            />
            {aiLoading ? "Analyzing with Gemini..." : "Analyze My SEO Now"}
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Quick-Prompt Chips */}
          <div className="flex flex-wrap gap-2">
            {[
              "Find quick wins to boost CTR & Page 1 rankings",
              "Rewrite our Title & Meta Description for higher clicks",
              "Suggest 6 Sydney suburb landing pages & blog topics",
              "What technical & content SEO fixes matter most right now?",
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={aiLoading}
                onClick={() => {
                  setAiQuestion(preset);
                  void runGeminiSeoAnalysis(preset);
                }}
                className="px-3 py-1.5 rounded-full bg-[#f3f8f8] hover:bg-[#e1f1f3] border border-[#cde0e3] text-[#07222b] text-[11px] font-semibold cursor-pointer transition disabled:opacity-50"
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Custom Question Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runGeminiSeoAnalysis();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ask Gemini anything about your SEO (e.g. 'How do we rank #1 for Carpet Cleaning Bankstown?')..."
              className="flex-1 px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {aiLoading ? "Thinking..." : "Ask Gemini"}
            </button>
          </form>

          {aiErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {aiErr}
            </div>
          )}

          {aiResult && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              {aiResult.summary && (
                <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] text-xs text-slate-800 leading-relaxed">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0a6c7a] mb-1">
                    Gemini Executive Summary
                  </div>
                  {aiResult.summary}
                </div>
              )}

              {aiResult.priorityActions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-900">
                    Recommended SEO Improvements ({aiResult.priorityActions.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {aiResult.priorityActions.map((act, idx) => (
                      <div
                        key={`${act.title}-${idx}`}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5 shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {idx + 1}. {act.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              act.priority === "HIGH"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : act.priority === "QUICK_WIN"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            {act.priority === "QUICK_WIN"
                              ? "Quick Win"
                              : act.priority}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {act.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(aiResult.suggestedTitle || aiResult.suggestedMetaDescription) && (
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-950">
                      Gemini Suggested Title &amp; Meta Description
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (aiResult.suggestedTitle)
                          setSerpTitle(aiResult.suggestedTitle);
                        if (aiResult.suggestedMetaDescription)
                          setSerpDesc(aiResult.suggestedMetaDescription);
                      }}
                      className="px-3 py-1 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Load into SERP Tester ↓
                    </button>
                  </div>
                  {aiResult.suggestedTitle && (
                    <div className="text-xs text-slate-800">
                      <strong className="text-slate-600">Title:</strong>{" "}
                      {aiResult.suggestedTitle}
                    </div>
                  )}
                  {aiResult.suggestedMetaDescription && (
                    <div className="text-xs text-slate-800">
                      <strong className="text-slate-600">Meta:</strong>{" "}
                      {aiResult.suggestedMetaDescription}
                    </div>
                  )}
                </div>
              )}

              {aiResult.keywordIdeas.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-900">
                    Sydney Keyword Ideas to Target Next
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {aiResult.keywordIdeas.map((kw) => (
                      <span
                        key={kw}
                        className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Automated SEO Suggestions & Quick-Win Opportunities */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#f5b841]" />
              Smart SEO Suggestions &amp; Quick-Win Opportunities
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automatically identifies striking-distance keywords (rank #4–#15) and
              low-CTR high-impression pages to prioritize next.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
            Live GSC Diagnostics
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card A: Striking-Distance Keywords */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Target className="w-4 h-4 text-[#0a6c7a]" />
              Striking-Distance Keywords (#4–#15)
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Almost top 3! Add these exact terms to page H1s, FAQ blocks, and
              internal links to push onto the top of Page 1.
            </p>
            {seoInsights.strikingDistance.length === 0 ? (
              <div className="text-xs text-slate-400 py-3">
                {data?.connected
                  ? "No striking-distance keywords found in this window — try switching to 90d."
                  : "Connect Search Console above to surface live striking-distance keywords."}
              </div>
            ) : (
              <div className="space-y-2">
                {seoInsights.strikingDistance.map((q) => (
                  <div
                    key={q.key}
                    className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {q.key}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {q.impressions} impr • {q.clicks} clicks
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[11px] font-bold shrink-0">
                      #{q.position.toFixed(1)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card B: Low-CTR High-Impression Fixes */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              Low-CTR Title/Meta Fixes (&lt; 3% CTR)
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Google is showing your site for these searches, but users aren&apos;t
              clicking. Refresh Title Tags with pricing, &ldquo;Sydney&rdquo;, and
              &ldquo;Bond-Back Guarantee&rdquo;.
            </p>
            {seoInsights.lowCtrQueries.length === 0 ? (
              <div className="text-xs text-slate-400 py-3">
                {data?.connected
                  ? "Great job! No high-impression low-CTR bottlenecks in this range."
                  : "Connect Search Console above to detect low-CTR queries & pages."}
              </div>
            ) : (
              <div className="space-y-2">
                {seoInsights.lowCtrQueries.map((q) => (
                  <div
                    key={q.key}
                    className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {q.key}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {q.impressions} impr • Pos #{q.position.toFixed(1)}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-mono text-[11px] font-bold shrink-0">
                      {q.ctr.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card C: Top-3 Winners to Protect */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Top-3 Rankings to Protect
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Your strongest organic traffic drivers. Keep these pages fresh with
              recent Sydney reviews, before/after photos, and fast load times.
            </p>
            {seoInsights.topWinners.length === 0 ? (
              <div className="text-xs text-slate-400 py-3">
                {data?.connected
                  ? "No top-3 queries in this date range yet — focus on the striking-distance keywords first!"
                  : "Connect Search Console above to monitor your top-3 rankings."}
              </div>
            ) : (
              <div className="space-y-2">
                {seoInsights.topWinners.map((q) => (
                  <div
                    key={q.key}
                    className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {q.key}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {q.clicks} clicks • {q.ctr.toFixed(1)}% CTR
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[11px] font-bold shrink-0">
                      #{q.position.toFixed(1)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. SERP Snippet Simulator + Interactive Sydney SEO Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SERP Preview Tool + Live Multi-Site Page Auditor */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                <Globe className="w-4 h-4 text-[#0a6c7a]" />
                Google SERP Title &amp; Live Page SEO Auditor
                {sitemapUrls.length > 0 && (
                  <span
                    title={sitemapSource || "Live XML Sitemap"}
                    className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold"
                  >
                    Live Sitemap ({sitemapUrls.length} URLs)
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Import your latest XML sitemap, switch across live pages, and
                audit with Gemini to see what you can do better.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void importLiveSitemap(selectedSite || data?.siteUrl || undefined)
                }
                disabled={sitemapLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#e9f6f8] hover:bg-[#d5eef2] disabled:opacity-50 text-[#0a6c7a] border border-[#cde0e3] text-xs font-bold cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${sitemapLoading ? "animate-spin" : ""}`}
                />
                {sitemapLoading ? "Importing..." : "Import Sitemap"}
              </button>
              <a
                href={auditUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold"
              >
                Open Page
                <ExternalLink className="w-3.5 h-3.5 text-[#0a6c7a]" />
              </a>
              <div className="inline-flex items-center rounded-xl border border-[#0a6c7a]/30 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={handleCyclePrevSite}
                  disabled={auditing}
                  title="Previous page in sitemap"
                  className="px-2.5 py-1.5 text-xs font-bold text-[#0a6c7a] hover:bg-[#e9f6f8] disabled:opacity-50 cursor-pointer"
                >
                  &larr;
                </button>
                <span className="px-2 py-1.5 text-[11px] font-mono font-bold text-slate-600 border-x border-slate-200 select-none">
                  {Math.max(1, auditCandidateUrls.indexOf(auditUrl) + 1)}/
                  {auditCandidateUrls.length}
                </span>
                <button
                  type="button"
                  onClick={handleCycleNextSite}
                  disabled={auditing}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {auditing ? "Scanning..." : "Next Page →"}
                </button>
              </div>
            </div>
          </div>

          {sitemapErr && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              {sitemapErr}
            </div>
          )}

          {/* Site / Page Selector + Live Audit Trigger */}
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Choose a website page to audit"
              value={
                auditCandidateUrls.includes(auditUrl) ? auditUrl : "__custom"
              }
              onChange={(e) => {
                if (e.target.value !== "__custom") {
                  void runLiveAudit(e.target.value);
                }
              }}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-medium text-slate-800"
            >
              {auditCandidateUrls.map((u) => (
                <option key={u} value={u}>
                  {u.replace(/^https?:\/\//i, "")}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void runLiveAudit(auditUrl, true)}
              disabled={auditing || pageAiLoading}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f5b841] hover:bg-[#eab034] disabled:opacity-50 text-[#07222b] text-xs font-extrabold cursor-pointer shrink-0 shadow-xs"
            >
              <Sparkles
                className={`w-3.5 h-3.5 ${
                  auditing || pageAiLoading ? "animate-spin" : ""
                }`}
              />
              {auditing || pageAiLoading ? "Auditing..." : "Audit + Gemini"}
            </button>
            <button
              type="button"
              onClick={() => void runLiveAudit(auditUrl, false)}
              disabled={auditing}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold cursor-pointer shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Quick Audit
            </button>
          </div>

          {auditErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {auditErr}
            </div>
          )}

          {/* Live Google Search Preview Box */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
              <span className="w-4 h-4 rounded-full bg-[#07222b] text-[#f5b841] text-[9px] font-bold inline-flex items-center justify-center">
                SK
              </span>
              <span className="truncate">
                {(() => {
                  try {
                    const u = new URL(auditUrl);
                    return `${u.origin}/${serpSlug.replace(/^\/+/, "")}`;
                  } catch {
                    return `https://squeakykleaners.com.au/${serpSlug.replace(/^\/+/, "")}`;
                  }
                })()}
              </span>
            </div>
            <a
              href={auditUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[17px] font-medium text-[#1a0dab] hover:underline leading-snug line-clamp-1 block"
            >
              {serpTitle || "Enter a page title..."}
            </a>
            <div className="text-xs text-slate-600 leading-relaxed line-clamp-2">
              {serpDesc || "Enter a meta description..."}
            </div>
          </div>

          {/* Live Audit Score + "What You Can Do Better" Recommendations */}
          {auditResult && (
            <div className="rounded-xl border border-[#cde0e3] bg-[#f3f8f8]/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#07222b] flex items-center gap-2">
                  <span>Live On-Page SEO Score:</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${
                      auditResult.score >= 80
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : auditResult.score >= 60
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    {auditResult.score} / 100
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-slate-600">
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    H1: {auditResult.h1Count}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    Words: {auditResult.wordCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    Missing Alt: {auditResult.missingAltImages}/
                    {auditResult.totalImages}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    Schema: {auditResult.hasJsonLd ? "Yes" : "No"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    What You Can Do Better on This Page
                  </div>
                  <button
                    type="button"
                    disabled={pageAiLoading}
                    onClick={() => void runGeminiOnCurrentPage()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#07222b] hover:bg-[#0a3c48] disabled:opacity-50 text-[#f5b841] text-[11px] font-bold cursor-pointer"
                  >
                    <Bot className="w-3 h-3" />
                    {pageAiLoading
                      ? "Gemini Analyzing..."
                      : "Deep Improve with Gemini"}
                  </button>
                </div>
                {auditResult.recommendations.map((rec, i) => (
                  <div
                    key={`${rec.title}-${i}`}
                    className={`p-2.5 rounded-lg border text-xs ${
                      rec.severity === "critical"
                        ? "bg-rose-50 border-rose-200 text-rose-900"
                        : rec.severity === "warning"
                          ? "bg-amber-50/80 border-amber-200 text-amber-950"
                          : "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                    }`}
                  >
                    <div className="font-bold">{rec.title}</div>
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {rec.detail}
                    </div>
                  </div>
                ))}
              </div>

              {pageAiErr && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {pageAiErr}
                </div>
              )}

              {pageAiResult && (
                <div className="rounded-xl bg-[#07222b] text-slate-100 p-3.5 space-y-2.5 border border-[#123d4a]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#f5b841] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Gemini Page Rewrite &amp; Deep Audit
                    </span>
                    {(pageAiResult.suggestedTitle ||
                      pageAiResult.suggestedMetaDescription) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (pageAiResult.suggestedTitle)
                            setSerpTitle(pageAiResult.suggestedTitle);
                          if (pageAiResult.suggestedMetaDescription)
                            setSerpDesc(pageAiResult.suggestedMetaDescription);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#f5b841] hover:bg-[#eab034] text-[#07222b] text-[10px] font-extrabold cursor-pointer"
                      >
                        Apply Rewrite to SERP Preview
                      </button>
                    )}
                  </div>
                  {pageAiResult.summary && (
                    <p className="text-[11px] text-[#cdeaf0] leading-relaxed">
                      {pageAiResult.summary}
                    </p>
                  )}
                  {pageAiResult.suggestedH1 && (
                    <div className="text-[11px] bg-white/10 rounded-lg px-2.5 py-1.5">
                      <strong className="text-[#f5b841]">Better H1:</strong>{" "}
                      {pageAiResult.suggestedH1}
                    </div>
                  )}
                  {pageAiResult.priorityActions.slice(0, 4).map((act, idx) => (
                    <div
                      key={`${act.title}-${idx}`}
                      className="text-[11px] bg-white/5 border border-white/10 rounded-lg p-2"
                    >
                      <div className="font-bold text-white">
                        {idx + 1}. {act.title}
                      </div>
                      <div className="text-slate-300 mt-0.5">{act.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-semibold text-slate-700">
                  SEO Title ({titleLen}/60 chars)
                </label>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${titleHealth.cls}`}
                >
                  {titleHealth.label}
                </span>
              </div>
              <input
                type="text"
                value={serpTitle}
                onChange={(e) => setSerpTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Page URL Slug
              </label>
              <input
                type="text"
                value={serpSlug}
                onChange={(e) => setSerpSlug(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white font-mono"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-semibold text-slate-700">
                  Meta Description ({descLen}/160 chars)
                </label>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${descHealth.cls}`}
                >
                  {descHealth.label}
                </span>
              </div>
              <textarea
                rows={3}
                value={serpDesc}
                onChange={(e) => setSerpDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
              />
            </div>
          </div>
        </div>

        {/* Interactive SEO Action Checklist + External Diagnostic Tools */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Squeaky Kleaners SEO Action Checklist
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Weekly &amp; monthly local Sydney SEO tasks ({checkedIds.length}/
                  {SEO_CHECKLIST_ITEMS.length} completed)
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {SEO_CHECKLIST_ITEMS.map((item) => {
                const done = checkedIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                      done
                        ? "bg-emerald-50/60 border-emerald-200"
                        : "bg-slate-50/50 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleChecklist(item.id)}
                      className="mt-0.5 accent-[#0a6c7a]"
                    />
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-bold ${
                          done ? "line-through text-emerald-800" : "text-slate-900"
                        }`}
                      >
                        {item.title}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        {item.desc}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Quick Diagnostic Launchers */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Quick SEO Diagnostic Tools
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fsqueakykleaners.com.au%2F"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                PageSpeed Insights <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://search.google.com/test/rich-results?url=https%3A%2F%2Fsqueakykleaners.com.au%2F"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Rich Results Test <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] text-xs font-semibold"
              >
                Google Search Console <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Saved SEO Audit & Gemini History (View Old Records & Delete) */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-[#0a6c7a]" />
              Saved SEO Audit &amp; Gemini Records ({savedRecords.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing only your own saved page audits &amp; Gemini SEO reports.
              Records are automatically deleted after 7 days.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSavedRecords()}
              disabled={loadingRecords}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingRecords ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            {savedRecords.length > 0 && (
              <button
                type="button"
                disabled={deletingRecordId === "__ALL__"}
                onClick={() => setConfirmDeleteSeo({ mode: "all" })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingRecordId === "__ALL__"
                  ? "Deleting..."
                  : "Delete All Old Records"}
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {savedRecords.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-400">
              No saved SEO audit or Gemini records yet. Run{" "}
              <strong>Audit + Gemini</strong> or{" "}
              <strong>Analyze My SEO Now</strong> above to save your first
              record.
            </div>
          ) : (
            savedRecords.map((rec) => {
              const isExpanded = expandedRecordId === rec.id;
              let parsedPayload: {
                question?: string;
                audit?: SeoPageAuditResult;
                gemini?: GeminiSeoAnalysisResponse;
              } = {};
              if (isExpanded) {
                try {
                  parsedPayload = JSON.parse(rec.payloadJson);
                } catch {
                  parsedPayload = {};
                }
              }
              return (
                <div key={rec.id} className="p-4 hover:bg-slate-50/70">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            rec.recordType === "GEMINI_ADVISOR"
                              ? "bg-indigo-50 text-[#0a6c7a] border-indigo-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {rec.recordType === "GEMINI_ADVISOR"
                            ? "Gemini Advisor"
                            : "Page Audit"}
                        </span>
                        {rec.score !== null && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                            Score {rec.score}/100
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500 truncate max-w-xs">
                          {rec.targetUrl.replace(/^https?:\/\//i, "")}
                        </span>
                      </div>
                      <div className="text-xs text-slate-800 font-medium line-clamp-2">
                        {rec.summary}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {rec.createdByName} &bull;{" "}
                        {new Date(rec.createdAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRecordId(isExpanded ? null : rec.id)
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] text-xs font-bold cursor-pointer"
                      >
                        {isExpanded ? "Hide" : "View Record"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingRecordId === rec.id}
                        onClick={() =>
                          setConfirmDeleteSeo({
                            mode: "single",
                            id: rec.id,
                            label: rec.targetUrl.replace(/^https?:\/\//i, ""),
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-200 space-y-2.5 text-xs">
                      {parsedPayload.question && (
                        <div className="text-slate-600">
                          <strong>Prompt:</strong> {parsedPayload.question}
                        </div>
                      )}
                      {parsedPayload.gemini?.suggestedTitle && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                          <div>
                            <strong>Suggested Title:</strong>{" "}
                            {parsedPayload.gemini.suggestedTitle}
                          </div>
                          {parsedPayload.gemini.suggestedMetaDescription && (
                            <div>
                              <strong>Suggested Meta:</strong>{" "}
                              {parsedPayload.gemini.suggestedMetaDescription}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (parsedPayload.gemini?.suggestedTitle)
                                setSerpTitle(parsedPayload.gemini.suggestedTitle);
                              if (
                                parsedPayload.gemini?.suggestedMetaDescription
                              )
                                setSerpDesc(
                                  parsedPayload.gemini.suggestedMetaDescription
                                );
                            }}
                            className="mt-1 px-2.5 py-1 rounded-md bg-[#0a6c7a] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Load into SERP Tester
                          </button>
                        </div>
                      )}
                      {(parsedPayload.gemini?.priorityActions || []).length >
                        0 && (
                        <div className="space-y-1.5">
                          {(parsedPayload.gemini?.priorityActions || []).map(
                            (a, idx) => (
                              <div
                                key={`${a.title}-${idx}`}
                                className="p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                              >
                                <div className="font-bold text-slate-900">
                                  {idx + 1}. {a.title}
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  {a.detail}
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}
                      {(parsedPayload.audit?.recommendations || []).length >
                        0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-slate-500 uppercase">
                            Page Audit Findings
                          </div>
                          {(parsedPayload.audit?.recommendations || []).map(
                            (r, idx) => (
                              <div
                                key={`${r.title}-${idx}`}
                                className="text-[11px] text-slate-700"
                              >
                                • <strong>{r.title}:</strong> {r.detail}
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Keyword Scanner, Competitor Gap & How-to-Use Analyzer */}
      <SeoKeywordAnalyzerCard
        sitemapUrls={sitemapUrls}
        defaultUrl={auditUrl || DEFAULT_AUDIT_URLS[0]}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteSeo)}
        title={
          confirmDeleteSeo?.mode === "all"
            ? "Delete All Saved SEO Records?"
            : "Delete Saved SEO Record?"
        }
        description={
          confirmDeleteSeo?.mode === "all"
            ? `This will permanently delete all ${savedRecords.length} saved SEO audit & Gemini history records.`
            : `This will permanently delete the saved SEO record for "${confirmDeleteSeo?.label || ""}".`
        }
        confirmLabel={
          confirmDeleteSeo?.mode === "all" ? "Delete All Records" : "Yes, Delete"
        }
        variant="danger"
        loading={Boolean(deletingRecordId)}
        onCancel={() => {
          if (!deletingRecordId) setConfirmDeleteSeo(null);
        }}
        onConfirm={() => {
          const target = confirmDeleteSeo;
          setConfirmDeleteSeo(null);
          if (!target) return;
          if (target.mode === "all") {
            void clearAllSeoRecords();
          } else if (target.id) {
            void deleteSeoRecord(target.id);
          }
        }}
      />
    </div>
  );
}
