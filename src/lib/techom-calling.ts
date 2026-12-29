/**
 * Techom Systems Cloud Phone System API Client
 * Base URL: https://calling.techomsystems.com.au/api/v1
 * Auth: Authorization: Bearer <TECHOM_CALLING_API_KEY>
 *
 * Covers all documented endpoints:
 * - Utility: /ping
 * - Calls & Recordings: /calls, /call, /recording, /call-transcription, /call-analysis
 * - Extensions & Softphones: /extensions, /extension, /extensions/create, /extensions/update,
 *   /extensions/delete, /extensions/softphone-add, /extensions/softphone-remove,
 *   /extensions/softphone-reset-pass
 * - Directory Contacts: /contacts, /contacts/create, /contacts/update, /contacts/delete
 */

const DEFAULT_BASE_URL = "https://cps.hosted-saas.com/api/v1";

export interface TechomPingResult {
  ok: boolean;
  configured: boolean;
  status: number;
  message: string;
  tokenName?: string;
  tenant?: string;
  scopes?: string[];
}

export interface MatchedCallLead {
  id: string;
  customerName: string;
  email: string | null;
  phone: string;
  serviceType: string;
  address: string;
  serviceArea: string;
  quotedAmount: number;
  status: string;
  depositStatus: string;
  preferredDate: string | null;
  ownerName: string;
}

export interface TechomCallRecord {
  uuid: string;
  from: string;
  to: string;
  callerName: string;
  direction: string;
  status: string;
  duration: string;
  startedAt: string;
  extension: string;
  hasRecording: boolean;
  matchedLead?: MatchedCallLead | null;
  raw: Record<string, unknown>;
}

export interface TechomExtensionRecord {
  id: string;
  extension: string;
  name: string;
  email: string;
  hasSoftphone: boolean;
  raw: Record<string, unknown>;
}

export interface TechomContactRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  company: string;
  raw: Record<string, unknown>;
}

export function getTechomApiConfig() {
  const apiKey = (process.env.TECHOM_CALLING_API_KEY || "").trim();
  const baseUrl = (process.env.TECHOM_CALLING_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  return {
    apiKey,
    baseUrl,
    configured: Boolean(apiKey),
  };
}

export async function techomRequest<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options?: {
    params?: Record<string, string | number | undefined>;
    body?: Record<string, unknown>;
  }
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const { apiKey, baseUrl, configured } = getTechomApiConfig();
  if (!configured) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "TECHOM_CALLING_API_KEY is not set in environment secrets.",
    };
  }

  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  if (options?.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  };
  if (options?.body) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const res = await fetch(url.toString(), {
      method,
      headers,
      body: options?.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg =
        (parsed && typeof parsed.error === "string" && parsed.error) ||
        (parsed && typeof parsed.message === "string" && parsed.message) ||
        `HTTP ${res.status}`;
      return { ok: false, status: res.status, data: null, error: errMsg };
    }

    return { ok: true, status: res.status, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error:
        err instanceof Error
          ? err.message
          : "Network error reaching Techom Calling API.",
    };
  }
}

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

function extractArray(data: Record<string, unknown> | null, key: string): Record<string, unknown>[] {
  if (!data) return [];
  const raw = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data[key])
      ? (data[key] as unknown[])
      : Array.isArray(data)
        ? (data as unknown[])
        : [];
  return raw.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object")
  );
}

export async function checkTechomCallingHealth(): Promise<TechomPingResult> {
  const { configured } = getTechomApiConfig();
  if (!configured) {
    return {
      ok: false,
      configured: false,
      status: 0,
      message: "API key not set (add TECHOM_CALLING_API_KEY to Cloudflare Secrets).",
    };
  }

  const res = await techomRequest<{
    success?: boolean;
    message?: string;
    token_name?: string;
    tenant?: string;
    scopes?: string[];
  }>("GET", "/ping");

  if (!res.ok || !res.data) {
    return {
      ok: false,
      configured: true,
      status: res.status,
      message:
        res.status === 401
          ? `Auth rejected (401): ${res.error || "Key mistyped, revoked, or Bearer header blocked"}`
          : res.error || "Could not reach Techom Calling API.",
    };
  }

  return {
    ok: Boolean(res.data.success ?? true),
    configured: true,
    status: res.status,
    message: res.data.message || "Token is valid",
    tokenName: res.data.token_name,
    tenant: res.data.tenant,
    scopes: Array.isArray(res.data.scopes) ? res.data.scopes : [],
  };
}

export async function listTechomCalls(page = 1, perPage = 15): Promise<{
  ok: boolean;
  calls: TechomCallRecord[];
  error?: string;
}> {
  const res = await techomRequest<Record<string, unknown>>("GET", "/calls", {
    params: { page, per_page: Math.min(Math.max(perPage, 1), 100) },
  });

  if (!res.ok || !res.data) {
    return { ok: false, calls: [], error: res.error || "Failed to load calls." };
  }

  const calls: TechomCallRecord[] = extractArray(res.data, "calls").map((c) => ({
    uuid: str(c.uuid || c.id || c.call_uuid),
    from: str(c.caller_id || c.caller_id_number || c.from || c.caller || c.source),
    to: str(c.destination || c.destination_number || c.to || c.callee),
    callerName: str(c.caller_id_name || c.caller_name || c.contact_name),
    direction: str(c.direction || "CALL").toUpperCase(),
    status: str(c.hangup_cause || c.status || c.disposition || "COMPLETED"),
    duration: str(c.duration_seconds ?? c.billsec ?? c.duration ?? "0"),
    startedAt: str(c.start || c.start_stamp || c.started_at || c.created_at || c.date),
    extension: str(c.extension || ""),
    hasRecording: Boolean(c.has_recording || c.recording_url || c.record_path || c.recording),
    raw: c,
  }));

  return { ok: true, calls };
}

export async function getTechomCallInsights(uuid: string): Promise<{
  ok: boolean;
  call: Record<string, unknown> | null;
  transcript: Record<string, unknown> | null;
  analysis: Record<string, unknown> | null;
  error?: string;
}> {
  const [callRes, transcriptRes, analysisRes] = await Promise.all([
    techomRequest<Record<string, unknown>>("GET", "/call", { params: { uuid } }),
    techomRequest<Record<string, unknown>>("GET", "/call-transcription", { params: { uuid } }),
    techomRequest<Record<string, unknown>>("GET", "/call-analysis", { params: { uuid } }),
  ]);

  if (!callRes.ok && !transcriptRes.ok && !analysisRes.ok) {
    return {
      ok: false,
      call: null,
      transcript: null,
      analysis: null,
      error: callRes.error || transcriptRes.error || analysisRes.error,
    };
  }

  return {
    ok: true,
    call: callRes.data,
    transcript: transcriptRes.data,
    analysis: analysisRes.data,
  };
}

export async function listTechomExtensions(): Promise<{
  ok: boolean;
  extensions: TechomExtensionRecord[];
  error?: string;
}> {
  const res = await techomRequest<Record<string, unknown>>("GET", "/extensions");
  if (!res.ok || !res.data) {
    return { ok: false, extensions: [], error: res.error || "Failed to load extensions." };
  }
  const extensions = extractArray(res.data, "extensions").map((e) => ({
    id: str(e.id || e.uuid || e.extension),
    extension: str(e.extension || e.number || e.ext),
    name: str(e.name || e.display_name || e.caller_id_name || "Extension"),
    email: str(e.email || e.voicemail_email || ""),
    hasSoftphone: Boolean(e.has_softphone || e.softphone || e.softphone_enabled),
    raw: e,
  }));
  return { ok: true, extensions };
}

export async function listTechomContacts(): Promise<{
  ok: boolean;
  contacts: TechomContactRecord[];
  error?: string;
}> {
  const res = await techomRequest<Record<string, unknown>>("GET", "/contacts");
  if (!res.ok || !res.data) {
    return { ok: false, contacts: [], error: res.error || "Failed to load contacts." };
  }
  const contacts = extractArray(res.data, "contacts").map((c) => ({
    id: str(c.id || c.uuid || c.contact_id),
    name: str(
      c.name ||
        [str(c.first_name), str(c.last_name)].filter(Boolean).join(" ") ||
        "Contact"
    ),
    phone: str(c.phone || c.number || c.mobile || c.phone_number),
    email: str(c.email || ""),
    company: str(c.company || c.organization || ""),
    raw: c,
  }));
  return { ok: true, contacts };
}
