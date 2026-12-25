"use client";

import { useCallback, useEffect, useState } from "react";
import type { GscAnalyticsResponse } from "@/lib/google-search-console";
import {
  BarChart3,
  ExternalLink,
  Eye,
  Link2,
  MousePointerClick,
  Percent,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";

export function GoogleSearchConsolePanel({
  returnPath,
}: {
  returnPath: "/designer" | "/analytics";
}) {
  const [days, setDays] = useState<7 | 28 | 90>(28);
  const [data, setData] = useState<GscAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [netErr, setNetErr] = useState<string | null>(null);

  const fetchGsc = useCallback(async (selectedDays: 7 | 28 | 90) => {
    const res = await fetch(`/api/gsc/data?days=${selectedDays}`, {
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
  }, []);

  const loadData = useCallback(
    async (selectedDays: 7 | 28 | 90) => {
      setLoading(true);
      setNetErr(null);
      try {
        const result = await fetchGsc(selectedDays);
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
    fetchGsc(days)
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
  }, [days, fetchGsc]);

  const maxDailyClicks = Math.max(
    1,
    ...(data?.daily || []).map((d) => d.clicks)
  );

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-[#0a6c7a]" />
            Google Search Console Performance
            {data?.connected && data.siteUrl && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                {data.siteUrl}
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {data?.connected && data.startDate
              ? `Organic Google Search performance (${data.startDate} to ${data.endDate})`
              : "Live organic clicks, impressions, CTR, top search queries, and top landing pages."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => void loadData(days)}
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
          <div className="py-8 text-center text-xs text-slate-400">
            Loading Google Search Console data...
          </div>
        ) : !data?.connected ? (
          <div className="p-5 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-sm font-bold text-[#07222b]">
                {data?.configured
                  ? "Ready to Connect Google Search Console"
                  : "Finish Google OAuth Setup to Load Live Search Data"}
              </div>
              {data?.configured ? (
                <p className="text-xs text-slate-600 max-w-xl">
                  Sign in once with your Google Search Console account to stream
                  live clicks, impressions, CTR, average position, top queries,
                  and top pages directly into the CRM.
                </p>
              ) : (
                <div className="text-xs text-slate-600 space-y-1 max-w-xl">
                  <p>
                    Client ID is connected, and{" "}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px]">
                      GOOGLE_OAUTH_CLIENT_SECRET
                    </code>{" "}
                    from your Google OAuth JSON file is needed to complete
                    connection.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Authorized Redirect URI in Google Cloud Console:{" "}
                    <code className="font-mono text-[#0a6c7a]">
                      {data?.redirectUri ||
                        "https://squeakycrm.com/api/gsc/callback"}
                    </code>
                  </p>
                </div>
              )}
            </div>

            {data?.configured && (
              <a
                href={`/api/gsc/connect?next=${encodeURIComponent(returnPath)}`}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shadow-xs shrink-0 transition"
              >
                <Link2 className="w-4 h-4" />
                Connect Google Search Console
              </a>
            )}
          </div>
        ) : (
          <>
            {data.error && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>{data.error}</span>
                <a
                  href={`/api/gsc/connect?next=${encodeURIComponent(returnPath)}`}
                  className="px-3 py-1 rounded-lg bg-[#0a6c7a] text-white font-semibold"
                >
                  Reconnect Google
                </a>
              </div>
            )}

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3]">
                <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                  <MousePointerClick className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Total Clicks
                </div>
                <div className="text-2xl font-extrabold text-[#07222b] mt-1">
                  {data.totals.clicks.toLocaleString()}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3]">
                <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Total Impressions
                </div>
                <div className="text-2xl font-extrabold text-[#07222b] mt-1">
                  {data.totals.impressions.toLocaleString()}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3]">
                <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Average CTR
                </div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {data.totals.ctr.toFixed(2)}%
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3]">
                <div className="text-[11px] font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Avg. Position
                </div>
                <div className="text-2xl font-extrabold text-[#0a6c7a] mt-1">
                  {data.totals.position > 0 ? data.totals.position.toFixed(1) : "—"}
                </div>
              </div>
            </div>

            {/* Daily Clicks Trend */}
            {data.daily.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#0a6c7a]" />
                  Daily Clicks Trend ({data.daily.length} days)
                </div>
                <div className="h-28 flex items-end gap-1 p-3 rounded-xl bg-slate-50 border border-slate-200 overflow-x-auto">
                  {data.daily.map((d) => {
                    const pct = Math.max(
                      6,
                      Math.round((d.clicks / maxDailyClicks) * 100)
                    );
                    return (
                      <div
                        key={d.key}
                        title={`${d.key}: ${d.clicks} clicks • ${d.impressions} impressions • Pos ${d.position}`}
                        className="flex-1 min-w-[6px] h-full flex items-end"
                      >
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full rounded-t bg-[#0a6c7a] hover:bg-[#f5b841] transition"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Top Queries & Top Pages */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Top Search Queries
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white border-b border-slate-100 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Query</th>
                        <th className="px-3 py-2 text-right">Clicks</th>
                        <th className="px-3 py-2 text-right">Impr.</th>
                        <th className="px-3 py-2 text-right">Pos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.topQueries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-slate-400"
                          >
                            No query data for this period.
                          </td>
                        </tr>
                      ) : (
                        data.topQueries.map((q) => (
                          <tr key={q.key} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 font-medium text-slate-800 max-w-[200px] truncate">
                              {q.key}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-[#0a6c7a]">
                              {q.clicks}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-600">
                              {q.impressions.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-500">
                              {q.position}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Top Landing Pages
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white border-b border-slate-100 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Page</th>
                        <th className="px-3 py-2 text-right">Clicks</th>
                        <th className="px-3 py-2 text-right">CTR</th>
                        <th className="px-3 py-2 text-right">Pos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.topPages.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-slate-400"
                          >
                            No page data for this period.
                          </td>
                        </tr>
                      ) : (
                        data.topPages.map((p) => {
                          const shortPath = p.key.replace(/^https?:\/\/[^/]+/i, "") || "/";
                          return (
                            <tr key={p.key} className="hover:bg-slate-50/70">
                              <td
                                className="px-3 py-2 font-mono text-[11px] text-slate-800 max-w-[220px] truncate"
                                title={p.key}
                              >
                                {shortPath}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-[#0a6c7a]">
                                {p.clicks}
                              </td>
                              <td className="px-3 py-2 text-right text-emerald-700 font-semibold">
                                {p.ctr}%
                              </td>
                              <td className="px-3 py-2 text-right text-slate-500">
                                {p.position}
                              </td>
                            </tr>
                          );
                        })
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
  );
}
