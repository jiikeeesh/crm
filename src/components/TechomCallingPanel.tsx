"use client";

import { useState } from "react";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  PhoneCall,
  RefreshCw,
  Sparkles,
  FileText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { TechomCallRecord, TechomPingResult } from "@/lib/techom-calling";

export function TechomCallingPanel({
  initialHealth,
}: {
  initialHealth: TechomPingResult;
}) {
  const [health, setHealth] = useState<TechomPingResult>(initialHealth);
  const [testing, setTesting] = useState(false);
  const [calls, setCalls] = useState<TechomCallRecord[]>([]);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [callsLoaded, setCallsLoaded] = useState(false);

  const [expandedUuid, setExpandedUuid] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState<string | null>(null);
  const [insightsMap, setInsightsMap] = useState<
    Record<
      string,
      {
        transcript: Record<string, unknown> | null;
        analysis: Record<string, unknown> | null;
        error?: string;
      }
    >
  >({});

  const runPing = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/techom/calls?action=ping", {
        cache: "no-store",
      });
      const data = (await res.json()) as TechomPingResult;
      setHealth(data);
    } catch {
      setHealth({
        ok: false,
        configured: true,
        status: 0,
        message: "Network error checking Techom API.",
      });
    } finally {
      setTesting(false);
    }
  };

  const loadCalls = async () => {
    setLoadingCalls(true);
    setCallsError(null);
    try {
      const res = await fetch("/api/techom/calls?action=calls&per_page=10", {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        calls?: TechomCallRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setCallsError(data.error || "Could not load recent calls.");
        setCalls([]);
      } else {
        setCalls(data.calls || []);
      }
      setCallsLoaded(true);
    } catch {
      setCallsError("Network error while fetching calls.");
    } finally {
      setLoadingCalls(false);
    }
  };

  const toggleInsights = async (uuid: string) => {
    if (expandedUuid === uuid) {
      setExpandedUuid(null);
      return;
    }
    setExpandedUuid(uuid);
    if (insightsMap[uuid]) return;

    setInsightLoading(uuid);
    try {
      const res = await fetch(
        `/api/techom/calls?action=detail&uuid=${encodeURIComponent(uuid)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        transcript?: Record<string, unknown> | null;
        analysis?: Record<string, unknown> | null;
        error?: string;
      };
      setInsightsMap((prev) => ({
        ...prev,
        [uuid]: {
          transcript: data.transcript || null,
          analysis: data.analysis || null,
          error: data.error,
        },
      }));
    } catch {
      setInsightsMap((prev) => ({
        ...prev,
        [uuid]: {
          transcript: null,
          analysis: null,
          error: "Network error loading call insights.",
        },
      }));
    } finally {
      setInsightLoading(null);
    }
  };

  return (
    <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="p-2.5 rounded-xl bg-[#0a6c7a]/10 text-[#0a6c7a] shrink-0">
            <Activity className="w-5 h-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Techom Cloud Phone API (Calls, Transcripts &amp; AI Analysis)
              </h2>
              {health.ok ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Connected{health.tenant ? ` • ${health.tenant}` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {health.configured ? "Needs Key Check" : "Key Not Set"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Connects to{" "}
              <code className="font-mono text-[#0a6c7a]">
                calling.techomsystems.com.au/api/v1
              </code>{" "}
              for call logs, transcripts, and AI call analysis.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void runPing()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold cursor-pointer transition"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`}
            />
            Test API Key
          </button>
          <button
            type="button"
            disabled={loadingCalls}
            onClick={() => void loadCalls()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            {loadingCalls ? "Loading..." : "Fetch Recent Calls"}
          </button>
        </div>
      </div>

      {/* Live Health Details */}
      <div
        className={`p-3 rounded-xl border text-xs space-y-1 ${
          health.ok
            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
            : "bg-amber-50/70 border-amber-200 text-amber-900"
        }`}
      >
        <div className="font-semibold">
          API Status: {health.message}
          {health.tokenName ? ` (${health.tokenName})` : ""}
        </div>
        {health.scopes && health.scopes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {health.scopes.map((s) => (
              <span
                key={s}
                className="px-2 py-0.5 rounded bg-white/80 border border-emerald-200 font-mono text-[10px] font-semibold text-emerald-800"
              >
                {s}
              </span>
            ))}
          </div>
        )}
        {!health.ok && (
          <div className="text-[11px] opacity-90">
            Make sure <code className="font-mono">TECHOM_CALLING_API_KEY</code>{" "}
            is set in Cloudflare Secrets and active in Techom&apos;s{" "}
            <strong>Keys</strong> tab.
          </div>
        )}
      </div>

      {/* Recent Calls List */}
      {callsError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {callsError}
        </div>
      )}

      {callsLoaded && !callsError && calls.length === 0 && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
          No recent calls returned from Techom Calling API.
        </div>
      )}

      {calls.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-700">
            Recent Calls ({calls.length})
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {calls.map((c) => {
              const isOpen = expandedUuid === c.uuid;
              const insight = insightsMap[c.uuid];
              return (
                <div key={c.uuid || `${c.from}-${c.startedAt}`} className="bg-white">
                  <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {c.direction}
                        </span>
                        <span>
                          {c.callerName ? `${c.callerName} (${c.from})` : c.from || "Unknown"}
                        </span>
                        {c.to && (
                          <span className="text-slate-400">→ {c.to}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {c.startedAt || "Recent"} • {c.duration}s • {c.status}
                      </div>
                    </div>

                    {c.uuid && (
                      <button
                        type="button"
                        onClick={() => void toggleInsights(c.uuid)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f3f8f8] hover:bg-[#e5f1f3] text-[#07222b] text-[11px] font-semibold cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3 text-[#0a6c7a]" />
                        Transcript &amp; AI
                        {isOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-1 bg-slate-50/70 border-t border-slate-100 text-[11px] space-y-2">
                      {insightLoading === c.uuid ? (
                        <div className="text-slate-500">
                          Loading transcript &amp; AI analysis...
                        </div>
                      ) : insight?.error ? (
                        <div className="text-rose-600">{insight.error}</div>
                      ) : (
                        <>
                          {insight?.analysis && (
                            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                              <div className="font-bold text-[#0a6c7a] flex items-center gap-1 mb-1">
                                <Sparkles className="w-3 h-3" />
                                AI Call Analysis
                              </div>
                              <pre className="whitespace-pre-wrap font-sans text-slate-700">
                                {JSON.stringify(insight.analysis, null, 2)}
                              </pre>
                            </div>
                          )}
                          {insight?.transcript && (
                            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                              <div className="font-bold text-slate-700 flex items-center gap-1 mb-1">
                                <FileText className="w-3 h-3" />
                                Transcript
                              </div>
                              <pre className="whitespace-pre-wrap font-sans text-slate-600 max-h-48 overflow-y-auto">
                                {JSON.stringify(insight.transcript, null, 2)}
                              </pre>
                            </div>
                          )}
                          {!insight?.analysis && !insight?.transcript && (
                            <div className="text-slate-500">
                              No transcript or AI analysis available for this call.
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
