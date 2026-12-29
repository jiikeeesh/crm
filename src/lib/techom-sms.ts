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
  if (!destination || destination.length < 9) {
    return {
      ok: false,
      httpStatus: 0,
      responseText: `Invalid SMS destination phone number: "${params.destination}"`,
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
    return {
      ok: res.ok,
      httpStatus: res.status,
      responseText: text.slice(0, 300) || `HTTP ${res.status}`,
      destination,
      sender,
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
