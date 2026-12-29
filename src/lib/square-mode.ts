/**
 * Detects whether Square is currently running in Sandbox (test) mode.
 *
 * While Square is using Sandbox keys (`SQUARE_ENVIRONMENT=sandbox` or a `sandbox-` application ID),
 * all customer-facing Quote PDFs, Tax Invoice PDFs, Payment Request emails, and Payment Confirmation
 * emails automatically include a clear "SANDBOX / TEST MODE — NOT VALID" notice.
 *
 * The moment you switch `SQUARE_ENVIRONMENT` to `production` (with real Square production keys),
 * `isSquareSandboxMode()` returns `false` and all sandbox notices are automatically removed.
 */

export function isSquareSandboxMode(): boolean {
  const env = (process.env.SQUARE_ENVIRONMENT || "").trim().toLowerCase();
  if (env === "sandbox") return true;
  if (env === "production" || env === "prod" || env === "live") return false;
  const appId = (process.env.SQUARE_APPLICATION_ID || "").trim().toLowerCase();
  if (appId.startsWith("sandbox-")) return true;
  return false;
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
