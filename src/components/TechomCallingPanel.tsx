"use client";

import { useState } from "react";
import Link from "next/link";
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
  Users,
  Smartphone,
  Plus,
  Trash2,
  KeyRound,
} from "lucide-react";
import type {
  TechomCallRecord,
  TechomContactRecord,
  TechomExtensionRecord,
  TechomPingResult,
} from "@/lib/techom-calling";

type PanelTab = "calls" | "contacts" | "extensions";

export function TechomCallingPanel({
  initialHealth,
}: {
  initialHealth: TechomPingResult;
}) {
  const [activeTab, setActiveTab] = useState<PanelTab>("calls");
  const [health, setHealth] = useState<TechomPingResult>(initialHealth);
  const [testing, setTesting] = useState(false);

  // Calls state
  const [calls, setCalls] = useState<TechomCallRecord[]>([]);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [callsLoaded, setCallsLoaded] = useState(false);
  const [savingRecUuid, setSavingRecUuid] = useState<string | null>(null);
  const [savedRecUuids, setSavedRecUuids] = useState<string[]>([]);
  const [playingUuid, setPlayingUuid] = useState<string | null>(null);
  const [audioErrorUuid, setAudioErrorUuid] = useState<string | null>(null);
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

  // Directory Contacts state
  const [contacts, setContacts] = useState<TechomContactRecord[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  // Extensions & Softphones state
  const [extensions, setExtensions] = useState<TechomExtensionRecord[]>([]);
  const [loadingExt, setLoadingExt] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [extLoaded, setExtLoaded] = useState(false);
  const [extNotice, setExtNotice] = useState<string | null>(null);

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
      const res = await fetch("/api/techom/calls?action=calls&per_page=15", {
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

  const loadContacts = async () => {
    setLoadingContacts(true);
    setContactsError(null);
    try {
      const res = await fetch("/api/techom/calls?action=contacts", {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        contacts?: TechomContactRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setContactsError(data.error || "Could not load directory contacts.");
        setContacts([]);
      } else {
        setContacts(data.contacts || []);
      }
      setContactsLoaded(true);
    } catch {
      setContactsError("Network error while fetching directory contacts.");
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim() || !newContactPhone.trim()) return;
    setSavingContact(true);
    setContactsError(null);
    setContactNotice(null);
    try {
      const res = await fetch("/api/techom/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_contact",
          payload: {
            name: newContactName.trim(),
            phone: newContactPhone.trim(),
            email: newContactEmail.trim() || undefined,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setContactsError(data.error || "Could not create contact.");
      } else {
        setContactNotice(`Added "${newContactName.trim()}" to Techom Directory.`);
        setNewContactName("");
        setNewContactPhone("");
        setNewContactEmail("");
        void loadContacts();
      }
    } catch {
      setContactsError("Network error creating contact.");
    } finally {
      setSavingContact(false);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    setContactsError(null);
    setContactNotice(null);
    try {
      const res = await fetch("/api/techom/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete_contact",
          payload: { id: contactId },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setContactsError(data.error || "Could not delete contact.");
      } else {
        setContacts((prev) => prev.filter((c) => c.id !== contactId));
        setContactNotice("Deleted contact from Techom Directory.");
      }
    } catch {
      setContactsError("Network error deleting contact.");
    }
  };

  const loadExtensions = async () => {
    setLoadingExt(true);
    setExtError(null);
    try {
      const res = await fetch("/api/techom/calls?action=extensions", {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        extensions?: TechomExtensionRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setExtError(data.error || "Could not load extensions.");
        setExtensions([]);
      } else {
        setExtensions(data.extensions || []);
      }
      setExtLoaded(true);
    } catch {
      setExtError("Network error while fetching extensions.");
    } finally {
      setLoadingExt(false);
    }
  };

  const handleResetSoftphonePass = async (extension: string) => {
    setExtError(null);
    setExtNotice(null);
    try {
      const res = await fetch("/api/techom/calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "softphone_reset_pass",
          payload: { extension },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setExtError(data.error || "Could not reset softphone password.");
      } else {
        setExtNotice(`Requested new softphone password for Ext ${extension}.`);
      }
    } catch {
      setExtError("Network error resetting softphone password.");
    }
  };

  const handleSaveRecordingToCrm = async (c: TechomCallRecord) => {
    if (!c.uuid) return;
    setSavingRecUuid(c.uuid);
    setCallsError(null);
    try {
      const res = await fetch("/api/voicemails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_from_techom",
          uuid: c.uuid,
          callerName: c.callerName || (c.direction === "INBOUND" ? c.from : c.to) || "Techom Call",
          callerPhone: c.direction === "INBOUND" ? c.from : c.to,
          durationSeconds: Number(c.duration) || undefined,
          notes: `Archived ${c.direction} call (${c.from} -> ${c.to}) from Techom Cloud Phone.`,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setCallsError(data.error || "Could not save recording to CRM.");
      } else {
        setSavedRecUuids((prev) => (prev.includes(c.uuid) ? prev : [...prev, c.uuid]));
      }
    } catch {
      setCallsError("Network error saving recording to CRM.");
    } finally {
      setSavingRecUuid(null);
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
                Techom Cloud Phone API (Calls, Contacts &amp; Extensions)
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
              for calls, recordings, transcripts, AI analysis, contacts &amp;
              extensions.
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
      </div>

      {/* Sub-Tabs: Calls | Directory Contacts | Extensions & Softphones */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
        <div className="inline-flex items-center gap-1 bg-slate-100 rounded-full p-1">
          <button
            type="button"
            onClick={() => setActiveTab("calls")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
              activeTab === "calls"
                ? "bg-[#0a6c7a] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            Calls &amp; Recordings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("contacts")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
              activeTab === "contacts"
                ? "bg-[#0a6c7a] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Directory Contacts
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("extensions")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
              activeTab === "extensions"
                ? "bg-[#0a6c7a] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Extensions &amp; Softphones
          </button>
        </div>

        {activeTab === "calls" && (
          <button
            type="button"
            disabled={loadingCalls}
            onClick={() => void loadCalls()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            {loadingCalls ? "Loading..." : "Fetch Recent Calls"}
          </button>
        )}
        {activeTab === "contacts" && (
          <button
            type="button"
            disabled={loadingContacts}
            onClick={() => void loadContacts()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
          >
            <Users className="w-3.5 h-3.5" />
            {loadingContacts ? "Loading..." : "Load Contacts"}
          </button>
        )}
        {activeTab === "extensions" && (
          <button
            type="button"
            disabled={loadingExt}
            onClick={() => void loadExtensions()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition"
          >
            <Smartphone className="w-3.5 h-3.5" />
            {loadingExt ? "Loading..." : "Load Extensions"}
          </button>
        )}
      </div>

      {/* TAB 1: CALLS & RECORDINGS */}
      {activeTab === "calls" && (
        <div className="space-y-2">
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
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {calls.map((c) => {
                const isOpen = expandedUuid === c.uuid;
                const insight = insightsMap[c.uuid];
                return (
                  <div
                    key={c.uuid || `${c.from}-${c.startedAt}`}
                    className="bg-white"
                  >
                    <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {c.direction}
                          </span>
                          <span>
                            {c.callerName
                              ? `${c.callerName} (${c.from})`
                              : c.from || "Unknown"}
                          </span>
                          {c.to && (
                            <span className="text-slate-400">→ {c.to}</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {c.startedAt || "Recent"} • {c.duration}s
                          {c.extension ? ` • Ext ${c.extension}` : ""} •{" "}
                          {c.status}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.uuid && c.hasRecording && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setAudioErrorUuid(null);
                                setPlayingUuid((prev) =>
                                  prev === c.uuid ? null : c.uuid
                                );
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                playingUuid === c.uuid
                                  ? "bg-[#0a6c7a] text-white"
                                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                              }`}
                            >
                              {playingUuid === c.uuid
                                ? "Hide Audio"
                                : "Play Recording"}
                            </button>
                            <button
                              type="button"
                              disabled={
                                savingRecUuid === c.uuid ||
                                savedRecUuids.includes(c.uuid)
                              }
                              onClick={() => void handleSaveRecordingToCrm(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 text-emerald-800 border border-emerald-200 text-[11px] font-semibold cursor-pointer"
                            >
                              {savedRecUuids.includes(c.uuid)
                                ? "Saved ✓"
                                : savingRecUuid === c.uuid
                                  ? "Saving..."
                                  : "Save to CRM"}
                            </button>
                          </>
                        )}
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
                    </div>

                    {/* Inline Audio Player (plays right on the same page) */}
                    {c.uuid && playingUuid === c.uuid && (
                      <div className="mx-3 mb-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <audio
                          controls
                          autoPlay
                          preload="none"
                          src={`/api/techom/recording?uuid=${encodeURIComponent(c.uuid)}`}
                          onError={() => setAudioErrorUuid(c.uuid)}
                          className="w-full h-9"
                        />
                        {audioErrorUuid === c.uuid && (
                          <div className="text-[11px] text-amber-800 font-medium">
                            Recording audio is still processing or unavailable on Techom&rsquo;s server for this call.
                          </div>
                        )}
                      </div>
                    )}

                    {/* RBAC-Gated Matched Lead Details Strip */}
                    {c.matchedLead && (
                      <div className="mx-3 mb-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-emerald-900 bg-white px-2 py-0.5 rounded border border-emerald-200">
                              {c.matchedLead.id}
                            </span>
                            <span className="font-bold text-slate-900">
                              {c.matchedLead.customerName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                              {c.matchedLead.status.replaceAll("_", " ")}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200 text-[10px] font-semibold">
                              Deposit: {c.matchedLead.depositStatus.replaceAll("_", " ")}
                            </span>
                          </div>
                          <Link
                            href={`/leads/${c.matchedLead.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold transition"
                          >
                            Open Lead →
                          </Link>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 text-[11px] text-slate-700">
                          <div>
                            <span className="text-slate-500">Service:</span>{" "}
                            <strong>{c.matchedLead.serviceType}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Quote:</span>{" "}
                            <strong>
                              A${Number(c.matchedLead.quotedAmount || 0).toFixed(2)} incl. GST
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Owner:</span>{" "}
                            <strong>{c.matchedLead.ownerName}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Date:</span>{" "}
                            <strong>{c.matchedLead.preferredDate || "TBC"}</strong>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          <span className="text-slate-500">Address:</span>{" "}
                          {c.matchedLead.address} ({c.matchedLead.serviceArea})
                          {c.matchedLead.email ? ` • ${c.matchedLead.email}` : ""}
                        </div>
                      </div>
                    )}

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
                                <div className="font-bold text-slate-700 flex items-center gap-1 mb-1.5">
                                  <FileText className="w-3 h-3" />
                                  Transcript
                                </div>
                                {Array.isArray(insight.transcript.lines) &&
                                insight.transcript.lines.length > 0 ? (
                                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                                    {(
                                      insight.transcript.lines as {
                                        speaker?: string;
                                        start?: number;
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
                                No transcript or AI analysis available for this
                                call.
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
      )}

      {/* TAB 2: DIRECTORY CONTACTS */}
      {activeTab === "contacts" && (
        <div className="space-y-3">
          {contactsError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {contactsError}
            </div>
          )}
          {contactNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {contactNotice}
            </div>
          )}

          <form
            onSubmit={handleAddContact}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200"
          >
            <input
              required
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              placeholder="Contact Name *"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              required
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              placeholder="Phone (e.g. 0412...)*"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              type="email"
              value={newContactEmail}
              onChange={(e) => setNewContactEmail(e.target.value)}
              placeholder="Email (optional)"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="submit"
              disabled={savingContact}
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingContact ? "Adding..." : "Add Contact"}
            </button>
          </form>

          {contactsLoaded && !contactsError && contacts.length === 0 && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
              No directory contacts found.
            </div>
          )}

          {contacts.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {contacts.map((ct) => (
                <div
                  key={ct.id || `${ct.name}-${ct.phone}`}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                >
                  <div>
                    <div className="font-bold text-slate-900">{ct.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {ct.phone}
                      {ct.email ? ` • ${ct.email}` : ""}
                      {ct.company ? ` • ${ct.company}` : ""}
                    </div>
                  </div>
                  {ct.id && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteContact(ct.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXTENSIONS & SOFTPHONES */}
      {activeTab === "extensions" && (
        <div className="space-y-3">
          {extError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {extError}
            </div>
          )}
          {extNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              {extNotice}
            </div>
          )}
          {extLoaded && !extError && extensions.length === 0 && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
              No extensions returned from Techom Calling API.
            </div>
          )}
          {extensions.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {extensions.map((ext) => (
                <div
                  key={ext.id || ext.extension}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                >
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span className="font-mono px-2 py-0.5 rounded bg-[#e9f6f8] text-[#07222b]">
                        Ext {ext.extension}
                      </span>
                      <span>{ext.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {ext.email || "No email"} • Softphone:{" "}
                      <strong>{ext.hasSoftphone ? "Active" : "Not linked"}</strong>
                    </div>
                  </div>
                  {ext.extension && (
                    <button
                      type="button"
                      onClick={() => void handleResetSoftphonePass(ext.extension)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      Reset Softphone Pass
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
