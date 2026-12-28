/**
 * Techom Systems Cloud Phone System API Client
 * Base URL: https://calling.techomsystems.com.au/api/v1
 * Auth: Authorization: Bearer <TECHOM_CALLING_API_KEY>
 */

const DEFAULT_BASE_URL = "https://calling.techomsystems.com.au/api/v1";

export interface TechomPingResult {
  ok: boolean;
  configured: boolean;
  status: number;
  message: string;
  tokenName?: string;
  tenant?: string;
  scopes?: string[];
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
  hasRecording: boolean;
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

async function techomFetch<T = Record<string, unknown>>(
  path: string,
  params?: Record<string, string | number | undefined>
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
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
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

  const res = await techomFetch<{
    success?: boolean;
    message?: string;
    token_name?: string;
    tenant?: string;
    scopes?: string[];
  }>("/ping");

  if (!res.ok || !res.data) {
    return {
      ok: false,
      configured: true,
      status: res.status,
      message:
        res.status === 401
          ? `Auth rejected (401): ${res.error || "Key mistyped, revoked, or Bearer header blocked by proxy"}`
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

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

export async function listTechomCalls(page = 1, perPage = 15): Promise<{
  ok: boolean;
  calls: TechomCallRecord[];
  error?: string;
}> {
  const res = await techomFetch<Record<string, unknown>>("/calls", {
    page,
    per_page: Math.min(Math.max(perPage, 1), 100),
  });

  if (!res.ok || !res.data) {
    return { ok: false, calls: [], error: res.error || "Failed to load calls." };
  }

  const rawList = Array.isArray(res.data.data)
    ? res.data.data
    : Array.isArray(res.data.calls)
      ? res.data.calls
      : Array.isArray(res.data)
        ? (res.data as unknown[])
        : [];

  const calls: TechomCallRecord[] = rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((c) => ({
      uuid: str(c.uuid || c.id || c.call_uuid),
      from: str(c.caller_id_number || c.from || c.caller || c.source),
      to: str(c.destination_number || c.to || c.callee || c.destination),
      callerName: str(c.caller_id_name || c.caller_name || c.contact_name),
      direction: str(c.direction || "CALL").toUpperCase(),
      status: str(c.hangup_cause || c.status || c.disposition || "COMPLETED"),
      duration: str(c.billsec ?? c.duration ?? c.duration_seconds ?? "0"),
      startedAt: str(c.start_stamp || c.started_at || c.created_at || c.date),
      hasRecording: Boolean(c.record_path || c.has_recording || c.recording),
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
    techomFetch<Record<string, unknown>>("/call", { uuid }),
    techomFetch<Record<string, unknown>>("/call-transcription", { uuid }),
    techomFetch<Record<string, unknown>>("/call-analysis", { uuid }),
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
