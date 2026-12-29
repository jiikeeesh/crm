"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Headphones,
  PhoneCall,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { TechomCallRecord } from "@/lib/techom-calling";

export function LeadCallRecordsCard({
  customerPhone,
  customerName,
}: {
  customerPhone: string;
  customerName: string;
}) {
  const [calls, setCalls] = useState<TechomCallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedUuid, setExpandedUuid] = useState<string | null>(null);
  const [playingUuid, setPlayingUuid] = useState<string | null>(null);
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

  const fetchLeadCalls = async () => {
    if (!customerPhone.trim()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/techom/calls?action=calls&phone=${encodeURIComponent(customerPhone)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        calls?: TechomCallRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not load call records.");
        setCalls([]);
      } else {
        setCalls(data.calls || []);
      }
    } catch {
      setError("Network error loading call records.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const trimmed = customerPhone.trim();
    if (!trimmed) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(
          `/api/techom/calls?action=calls&phone=${encodeURIComponent(trimmed)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as {
          ok?: boolean;
          calls?: TechomCallRecord[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          setError(data.error || "Could not load call records.");
          setCalls([]);
        } else {
          setCalls(data.calls || []);
        }
      } catch {
        if (!cancelled) setError("Network error loading call records.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [customerPhone]);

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
          error: "Network error loading transcript & AI analysis.",
        },
      }));
    } finally {
      setInsightLoading(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[#0a6c7a]" />
            Call Recordings, Transcripts &amp; AI Analysis ({calls.length})
          </h2>
          <p className="text-xs text-slate-500">
            Live Techom call history matched to {customerName}&apos;s phone (
            <span className="font-mono">{customerPhone}</span>).
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void fetchLeadCalls()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold cursor-pointer transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Calls
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
          {error}
        </div>
      )}

      {!loading && !error && calls.length === 0 && (
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
          No Techom phone calls recorded yet for{" "}
          <span className="font-mono font-semibold">{customerPhone}</span>.
          After calling via Ringotel, click <strong>Refresh Calls</strong> to
          play the recording or view AI analysis.
        </div>
      )}

      {calls.length > 0 && (
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {calls.map((c) => {
            const isOpen = expandedUuid === c.uuid;
            const isPlaying = playingUuid === c.uuid;
            const insight = insightsMap[c.uuid];
            const recUrl = `/api/techom/recording?uuid=${encodeURIComponent(c.uuid)}`;

            return (
              <div key={c.uuid || c.startedAt} className="bg-white">
                <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          c.direction === "INBOUND"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-sky-50 text-sky-700 border border-sky-200"
                        }`}
                      >
                        {c.direction}
                      </span>
                      <span className="font-mono">{c.from}</span>
                      <span className="text-slate-400">→</span>
                      <span className="font-mono">{c.to}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {c.startedAt
                        ? new Date(c.startedAt).toLocaleString("en-AU", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                            timeZone: "Australia/Sydney",
                          })
                        : "Recent"}{" "}
                      • {c.duration}s
                      {c.extension ? ` • Ext ${c.extension}` : ""}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.uuid && c.hasRecording && (
                      <button
                        type="button"
                        onClick={() =>
                          setPlayingUuid(isPlaying ? null : c.uuid)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#07222b] hover:bg-[#0a6c7a] text-white text-[11px] font-semibold cursor-pointer transition"
                      >
                        <Headphones className="w-3 h-3 text-[#f5b841]" />
                        {isPlaying ? "Hide Audio" : "Play Recording"}
                      </button>
                    )}
                    {c.uuid && (
                      <button
                        type="button"
                        onClick={() => void toggleInsights(c.uuid)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f3f8f8] hover:bg-[#e5f1f3] text-[#07222b] text-[11px] font-semibold cursor-pointer transition"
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
                </div>

                {isPlaying && c.uuid && (
                  <div className="px-3 pb-3 pt-1 bg-slate-50 border-t border-slate-100">
                    <audio
                      controls
                      preload="none"
                      src={recUrl}
                      className="w-full h-9"
                    />
                  </div>
                )}

                {isOpen && (
                  <div className="px-3 pb-3 pt-2 bg-slate-50/70 border-t border-slate-100 text-[11px] space-y-2">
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
                            <div className="font-bold text-slate-700 flex items-center gap-1 mb-1.5">
                              <FileText className="w-3 h-3" />
                              Transcript
                            </div>
                            {Array.isArray(insight.transcript.lines) &&
                            insight.transcript.lines.length > 0 ? (
                              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                                {(
                                  insight.transcript.lines as {
                                    speaker?: string;
                                    text?: string;
                                  }[]
                                ).map((ln, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-start gap-2 text-xs"
                                  >
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                                        ln.speaker === "rep"
                                          ? "bg-[#e9f6f8] text-[#07222b]"
                                          : "bg-slate-100 text-slate-700"
                                      }`}
                                    >
                                      {ln.speaker || "speaker"}
                                    </span>
                                    <span className="text-slate-700 leading-relaxed">
                                      {ln.text || ""}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <pre className="whitespace-pre-wrap font-sans text-slate-600 max-h-48 overflow-y-auto">
                                {JSON.stringify(insight.transcript, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}
                        {!insight?.analysis && !insight?.transcript && (
                          <div className="text-slate-500">
                            No transcript or AI analysis available for this call
                            yet.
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
      )}
    </div>
  );
}
