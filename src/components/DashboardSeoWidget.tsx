"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { GscAnalyticsResponse } from "@/lib/google-search-console";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Link2,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

function shortPath(url: string): string {
  try {
    const p = new URL(url).pathname;
    return p === "/" ? "/ (Homepage)" : p;
  } catch {
    return url.replace(/^https?:\/\/[^/]+/, "") || "/";
  }
}

export function DashboardSeoWidget() {
  const [data, setData] = useState<GscAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/gsc/data?days=28", { cache: "no-store" })
      .then((res) =>
        res.ok ? (res.json() as Promise<GscAnalyticsResponse>) : null
      )
      .then((json) => {
        if (active) setData(json);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const { mostSearched, leastSearched } = useMemo(() => {
    const pages = [...(data?.topPages || [])];
    if (pages.length === 0) {
      return { mostSearched: [], leastSearched: [] };
    }
    const byImpressionsDesc = [...pages].sort(
      (a, b) => b.impressions - a.impressions || b.clicks - a.clicks
    );
    const most = byImpressionsDesc.slice(0, 5);
    const mostKeys = new Set(most.map((p) => p.key));
    const remaining = byImpressionsDesc
      .filter((p) => !mostKeys.has(p.key))
      .reverse();
    const least =
      remaining.length > 0
        ? remaining.slice(0, 5)
        : [...byImpressionsDesc].reverse().slice(0, Math.min(5, pages.length));

    return { mostSearched: most, leastSearched: least };
  }, [data]);

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
            <Search className="w-4 h-4 text-[#0a6c7a]" />
            SEO Page Performance (Last 28 Days)
            {data?.connected && data.siteUrl && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">
                {data.siteUrl}
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live Google Search Console breakdown of your most-searched and
            least-searched website pages.
          </p>
        </div>

        <Link
          href="/analytics?tab=seo"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] text-xs font-bold shrink-0 transition"
        >
          Full SEO &amp; Gemini Hub
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="p-5">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : !data?.connected || data?.error ? (
          <div
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              data?.error
                ? "bg-amber-50 border-amber-200"
                : "bg-[#f3f8f8] border-[#cde0e3]"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {data?.error && (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div
                  className={`text-xs font-bold ${
                    data?.error ? "text-amber-950" : "text-[#07222b]"
                  }`}
                >
                  {data?.error
                    ? "Google Search Console Needs Reconnection"
                    : "Google Search Console Not Connected Yet"}
                </div>
                <p
                  className={`text-[11px] mt-0.5 ${
                    data?.error ? "text-amber-900" : "text-slate-600"
                  }`}
                >
                  {data?.error ||
                    "Connect Search Console once to see your most-searched and least-searched pages right here on the dashboard."}
                </p>
              </div>
            </div>
            {data?.configured && (
              <a
                href="/api/gsc/connect?next=%2Fanalytics%3Ftab%3Dseo"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                {data?.error ? "Reconnect Search Console" : "Connect Search Console"}
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-medium">
                  Clicks
                </div>
                <div className="text-lg font-extrabold text-[#0a6c7a]">
                  {(data.totals?.clicks ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-medium">
                  Impressions
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  {(data.totals?.impressions ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-medium">
                  Avg CTR
                </div>
                <div className="text-lg font-extrabold text-emerald-700">
                  {(data.totals?.ctr ?? 0).toFixed(2)}%
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] text-slate-500 font-medium">
                  Avg Position
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  #{(data.totals?.position ?? 0).toFixed(1)}
                </div>
              </div>
            </div>

            {/* Most Searched vs Least Searched Pages */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Most Searched */}
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 overflow-hidden">
                <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                    Most Searched Pages
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700">
                    Highest visibility
                  </span>
                </div>
                <div className="divide-y divide-emerald-100">
                  {mostSearched.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-400">
                      No page search data yet.
                    </div>
                  ) : (
                    mostSearched.map((p, idx) => (
                      <div
                        key={p.key}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white/80 hover:bg-white"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <a
                            href={p.key}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-slate-800 hover:text-[#0a6c7a] truncate inline-flex items-center gap-1"
                            title={p.key}
                          >
                            <span className="truncate">{shortPath(p.key)}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0 opacity-60" />
                          </a>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                            {p.impressions.toLocaleString()} impr
                          </span>
                          <span className="font-semibold text-[#0a6c7a]">
                            {p.clicks} clicks
                          </span>
                          <span className="font-mono text-slate-500">
                            #{p.position.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Least Searched */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/30 overflow-hidden">
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
                    Least Searched Pages
                  </span>
                  <span className="text-[10px] font-semibold text-amber-800">
                    Needs SEO boost
                  </span>
                </div>
                <div className="divide-y divide-amber-100">
                  {leastSearched.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-400">
                      Not enough pages indexed yet.
                    </div>
                  ) : (
                    leastSearched.map((p, idx) => (
                      <div
                        key={p.key}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white/80 hover:bg-white"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <a
                            href={p.key}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-slate-800 hover:text-[#0a6c7a] truncate inline-flex items-center gap-1"
                            title={p.key}
                          >
                            <span className="truncate">{shortPath(p.key)}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0 opacity-60" />
                          </a>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-900">
                            {p.impressions.toLocaleString()} impr
                          </span>
                          <span className="font-semibold text-slate-600">
                            {p.clicks} clicks
                          </span>
                          <span className="font-mono text-slate-500">
                            #{p.position.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
