/**
 * Ringotel Business Phone & SMS Configuration Helper
 * Available strictly to roles with the `ringotel:access` permission
 * (Sales, Admin/Owner, Developer).
 *
 * Credentials are read from environment variables / Cloudflare Worker secrets
 * so passwords are never committed to source control.
 */

export interface RingotelConfig {
  domain: string;
  username: string;
  password: string | null;
  portalUrl: string;
  webAppUrl: string;
  callAlertsWebhookUrl: string;
  hasPassword: boolean;
}

export function getRingotelConfig(): RingotelConfig {
  const domain = (process.env.RINGOTEL_DOMAIN || "squeaky-kleaners").trim();
  const username = (process.env.RINGOTEL_USERNAME || "app-njnuryi").trim();
  const password = (process.env.RINGOTEL_PASSWORD || "").trim() || null;

  return {
    domain,
    username,
    password,
    portalUrl: "https://ringotel.com/",
    webAppUrl: "https://calling.techomsystems.com.au/",
    callAlertsWebhookUrl: "https://squeakycrm.com/api/webhooks/call-alerts",
    hasPassword: Boolean(password),
  };
}

/**
 * Normalizes an Australian or international phone number into a clean dialable
 * string for `tel:` and `sms:` links (preserves leading `+`, strips spaces/dashes).
 */
export function normalizeDialablePhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return "";
  const cleaned = trimmed.replace(/[^0-9+]/g, "");
  if (!cleaned) return "";
  // Convert AU local mobile 04xx... to +614xx... when no country code is present
  if (cleaned.startsWith("04") && cleaned.length === 10) {
    return `+61${cleaned.slice(1)}`;
  }
  return cleaned;
}
