import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { sequences } from "@/db/schema";

/**
 * Dual-mode Square Environment Controller (Sandbox vs Production).
 *
 * - Both Sandbox and Production credentials live securely in Cloudflare Worker Secrets
 *   (`SQUARE_PROD_*` for live production; `SQUARE_SANDBOX_*` or legacy sandbox `SQUARE_*` for sandbox).
 * - Admin / Developer can switch between `production` and `sandbox` at runtime in
 *   Settings -> Integrations (persisted in D1 `sequences` key `SQUARE_ACTIVE_MODE`).
 * - When in `sandbox` mode (or when a Developer explicitly checks "Send as Sandbox Test Quote"):
 *   all customer-facing Quote PDFs, Tax Invoice PDFs, Emails, and SMS include clear
 *   "[SANDBOX TEST]" / "SANDBOX / TEST MODE — NOT VALID" notices.
 * - When switched to `production` mode: `isSquareSandboxMode()` returns `false` and ALL
 *   sandbox prefixes and banners are automatically removed.
 */

export type SquareMode = "sandbox" | "production";

const SQUARE_MODE_SEQ_KEY = "SQUARE_ACTIVE_MODE";
const MODE_CACHE_TTL_MS = 15_000;

let cachedMode: SquareMode | null = null;
let cachedModeExpiresAt = 0;

function getEnvFallbackSquareMode(): SquareMode {
  const env = (process.env.SQUARE_ENVIRONMENT || "").trim().toLowerCase();
  if (env === "sandbox") return "sandbox";
  if (env === "production" || env === "prod" || env === "live") {
    return "production";
  }
  const appId = (process.env.SQUARE_APPLICATION_ID || "").trim().toLowerCase();
  if (appId.startsWith("sandbox-")) return "sandbox";
  if (process.env.SQUARE_PROD_ACCESS_TOKEN) return "production";
  return "sandbox";
}

export function hasSquareProductionKeys(): boolean {
  const prodToken = (process.env.SQUARE_PROD_ACCESS_TOKEN || "").trim();
  if (prodToken) return true;
  const legacyEnv = (process.env.SQUARE_ENVIRONMENT || "").trim().toLowerCase();
  const legacyApp = (process.env.SQUARE_APPLICATION_ID || "").trim().toLowerCase();
  const legacyToken = (process.env.SQUARE_ACCESS_TOKEN || "").trim();
  return Boolean(
    legacyToken && legacyEnv !== "sandbox" && !legacyApp.startsWith("sandbox-")
  );
}

export function hasSquareSandboxKeys(): boolean {
  const sbToken = (process.env.SQUARE_SANDBOX_ACCESS_TOKEN || "").trim();
  if (sbToken) return true;
  const legacyEnv = (process.env.SQUARE_ENVIRONMENT || "").trim().toLowerCase();
  const legacyApp = (process.env.SQUARE_APPLICATION_ID || "").trim().toLowerCase();
  const legacyToken = (process.env.SQUARE_ACCESS_TOKEN || "").trim();
  return Boolean(
    legacyToken && (legacyEnv === "sandbox" || legacyApp.startsWith("sandbox-"))
  );
}

export function invalidateSquareModeCache(): void {
  cachedMode = null;
  cachedModeExpiresAt = 0;
}

/**
 * Syncs the active Square mode from D1 into the in-memory isolate cache (15s TTL).
 * Call before rendering Admin Integrations, generating quotes/emails/PDFs, or creating Square links.
 */
export async function syncSquareModeFromDb(db: Database): Promise<SquareMode> {
  const now = Date.now();
  if (cachedMode && cachedModeExpiresAt > now) {
    return cachedMode;
  }
  try {
    const row = (
      await db
        .select()
        .from(sequences)
        .where(eq(sequences.key, SQUARE_MODE_SEQ_KEY))
        .limit(1)
    )[0];
    if (row) {
      const mode: SquareMode = row.nextValue === 0 ? "production" : "sandbox";
      cachedMode = mode;
      cachedModeExpiresAt = now + MODE_CACHE_TTL_MS;
      return mode;
    }
  } catch {
    // Fallback to env if DB read fails transiently
  }
  const fallback = getEnvFallbackSquareMode();
  cachedMode = fallback;
  cachedModeExpiresAt = now + MODE_CACHE_TTL_MS;
  return fallback;
}

/**
 * Persists the active Square mode ("production" | "sandbox") in D1 and updates the isolate cache immediately.
 */
export async function setSquareModeInDb(
  db: Database,
  mode: SquareMode
): Promise<void> {
  const nextValue = mode === "production" ? 0 : 1;
  const prefix = mode === "production" ? "PRODUCTION" : "SANDBOX";
  await db
    .insert(sequences)
    .values({
      key: SQUARE_MODE_SEQ_KEY,
      prefix,
      padLength: 1,
      nextValue,
    })
    .onConflictDoUpdate({
      target: sequences.key,
      set: { prefix, nextValue },
    });
  cachedMode = mode;
  cachedModeExpiresAt = Date.now() + MODE_CACHE_TTL_MS;
}

export function getActiveSquareMode(): SquareMode {
  if (cachedMode) return cachedMode;
  return getEnvFallbackSquareMode();
}

export function isSquareSandboxMode(forceSandbox?: boolean): boolean {
  if (forceSandbox === true) return true;
  if (forceSandbox === false) return false;
  return getActiveSquareMode() === "sandbox";
}

export const SQUARE_SANDBOX_PDF_NOTICE =
  "SANDBOX TEST MODE — NOT VALID: Issued with Square Sandbox test keys for testing only. Not a valid payment or official Tax Invoice.";

export const SQUARE_SANDBOX_TEXT_NOTICE =
  "[SANDBOX TEST MODE — NOT VALID] This email/document was generated using Square Sandbox test keys for testing only and is NOT valid as a real payment or official Tax Invoice.";

export const SQUARE_SANDBOX_EMAIL_BANNER_HTML = `
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
    <tr>
      <td style="background:#fef2f2;border:1.5px solid #fca5a5;border-left:5px solid #dc2626;border-radius:10px;padding:12px 14px;font-size:12.5px;line-height:1.55;color:#7f1d1d;">
        <strong style="color:#991b1b;">SANDBOX / TEST MODE &mdash; NOT VALID:</strong> This quote, payment link, or invoice was generated using <strong>Square Sandbox test keys</strong> for testing only and is <strong>not valid</strong> as a real payment or official Tax Invoice.
      </td>
    </tr>
  </table>
`;
