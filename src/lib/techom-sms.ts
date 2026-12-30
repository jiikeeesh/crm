/**
 * Techom / Hosted-SaaS SMS Gateway Client (`https://sms.hosted-saas.com/api/send`)
 *
 * Auth: Authorization: Token <TECHOM_SMS_API_KEY>
 * Endpoint: POST https://sms.hosted-saas.com/api/send
 * Body: { "destination": "61400123456", "sender": "Squeaky", "message": "..." }
 */

const DEFAULT_SMS_BASE_URL = "https://sms.hosted-saas.com";
const DEFAULT_SMS_SENDER = "Squeaky";

export function isTechomSmsConfigured(): boolean {
  return Boolean((process.env.TECHOM_SMS_API_KEY || "").trim());
}

/**
 * Extracts the exact `credits` number billed by Techom's API from a stored
 * `notifications.provider_response` string (e.g. `..."credits":1...`).
 * Falls back to 1 credit per sent SMS if not present.
 */
export function extractTechomBilledCredits(
  providerResponse: string | null | undefined
): number {
  const raw = String(providerResponse || "");
  const m = raw.match(/"credits"\s*:\s*"?(\d+(?:\.\d+)?)"?/i);
  if (m && m[1]) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 1;
}

/**
 * Formats an Australian mobile/phone number into the exact digit-only format
 * expected by `sms.hosted-saas.com` (e.g. `61400123456`, no leading `+`).
 */
export function formatAuSmsDestination(rawPhone: string): string {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("61") && digits.length >= 11) {
    return digits;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `61${digits.slice(1)}`;
  }
  if (digits.startsWith("4") && digits.length === 9) {
    return `61${digits}`;
  }
  return digits;
}

export interface TechomSmsResult {
  ok: boolean;
  httpStatus: number;
  responseText: string;
  destination: string;
  sender: string;
  messageId?: string;
}

export async function checkTechomSmsStatus(messageId: string): Promise<{
  ok: boolean;
  status: string;
  credits?: string;
  responseText: string;
}> {
  const apiKey = (process.env.TECHOM_SMS_API_KEY || "").trim();
  const baseUrl = (process.env.TECHOM_SMS_BASE_URL || DEFAULT_SMS_BASE_URL)
    .trim()
    .replace(/\/+$/, "");

  if (!apiKey || !messageId.trim()) {
    return { ok: false, status: "UNKNOWN", responseText: "Missing API key or message ID." };
  }

  try {
    const res = await fetch(`${baseUrl}/api/status`, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ id: messageId.trim() }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      credits?: string;
      response?: string;
    };
    return {
      ok: res.ok,
      status: String(data.status || "UNKNOWN").toUpperCase(),
      credits: data.credits,
      responseText: data.response || `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: "ERROR",
      responseText: err instanceof Error ? err.message : "Status check failed",
    };
  }
}

export async function sendTechomSms(params: {
  destination: string;
  message: string;
  sender?: string;
}): Promise<TechomSmsResult> {
  const apiKey = (process.env.TECHOM_SMS_API_KEY || "").trim();
  const baseUrl = (
    process.env.TECHOM_SMS_BASE_URL || DEFAULT_SMS_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");
  const sender = (
    params.sender ||
    process.env.TECHOM_SMS_SENDER ||
    DEFAULT_SMS_SENDER
  )
    .trim()
    .slice(0, 11);

  const destination = formatAuSmsDestination(params.destination);

  if (!apiKey) {
    return {
      ok: false,
      httpStatus: 0,
      responseText: "TECHOM_SMS_API_KEY is not configured.",
      destination,
      sender,
    };
  }
  if (!destination || !/^614\d{8}$/.test(destination)) {
    return {
      ok: false,
      httpStatus: 0,
      responseText: `Skipped: "${params.destination}" is not a valid Australian mobile number (04XX XXX XXX / +614XX XXX XXX). Prevented credit waste on non-AU/invalid number.`,
      destination,
      sender,
    };
  }

  try {
    const res = await fetch(`${baseUrl}/api/send`, {
      method: "POST",
      headers: {
        Authorization: `Token ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        destination,
        sender,
        message: params.message,
      }),
    });
    const text = await res.text().catch(() => "");
    let messageId: string | undefined;
    try {
      const parsed = JSON.parse(text) as { id?: string };
      if (parsed?.id) messageId = parsed.id;
    } catch {
      // Non-JSON response
    }
    return {
      ok: res.ok,
      httpStatus: res.status,
      responseText: text.slice(0, 300) || `HTTP ${res.status}`,
      destination,
      sender,
      messageId,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      responseText: err instanceof Error ? err.message : "SMS network error",
      destination,
      sender,
    };
  }
}
