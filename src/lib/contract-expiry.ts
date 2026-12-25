import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { contracts } from "@/db/schema";
import { getAppBaseUrl } from "@/lib/app-url";
import { sendNotification } from "@/lib/notifications";

export const CONTRACT_EXPIRY_DAYS = 7;
export const CONTRACT_EXPIRY_MS = CONTRACT_EXPIRY_DAYS * 86_400_000;

export function isContractLinkExpired(contract: {
  status: string;
  lastSentAt?: string | null;
  createdAt: string;
}): boolean {
  if (contract.status === "INACTIVE") return true;
  if (contract.status !== "PENDING") return false;
  const refIso = contract.lastSentAt || contract.createdAt;
  const sentMs = Date.parse(refIso);
  if (Number.isNaN(sentMs)) return false;
  return Date.now() - sentMs >= CONTRACT_EXPIRY_MS;
}

/**
 * Finds all PENDING contracts that have not been filled/signed within 7 days,
 * marks them as INACTIVE (expiring their signing link), and emails an alert
 * from sales@squeakykleaners.com.au -> info@squeakykleaners.com.au.
 */
export async function expireStaleContracts(db: Database): Promise<number> {
  const pendingRows = await db
    .select()
    .from(contracts)
    .where(eq(contracts.status, "PENDING"));

  const expired = pendingRows.filter((c) => isContractLinkExpired(c));
  if (expired.length === 0) return 0;

  const baseUrl = await getAppBaseUrl();
  const contractsUrl = `${baseUrl}/contracts`;
  let count = 0;

  for (const c of expired) {
    // Atomic update: only flip PENDING -> INACTIVE once so we never double-email
    const updated = await db
      .update(contracts)
      .set({ status: "INACTIVE" })
      .where(eq(contracts.id, c.id))
      .returning({ id: contracts.id });

    if (updated.length === 0) continue;
    count++;

    const sentDateLabel = new Date(
      c.lastSentAt || c.createdAt
    ).toLocaleDateString("en-AU", {
      timeZone: "Australia/Sydney",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const subject = `Contract Expired (7 Days Unfilled): ${c.id} — ${c.recipientEmail}`;
    const text = [
      `Hello Squeaky Kleaners Team,`,
      ``,
      `Contract ${c.id} (${c.roleTitle}) sent to ${c.recipientEmail} on ${sentDateLabel} was not completed within 7 days.`,
      ``,
      `Status: Marked as INACTIVE`,
      `Signing Link: Expired (must be resent to issue a fresh 7-day link)`,
      ``,
      `Open Billing & Legal -> Contracts to resend or manage this contract:`,
      contractsUrl,
      ``,
      `— Squeaky Kleaners Sales Team`,
    ].join("\n");

    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
        <div style="background:#07222b;color:#ffffff;padding:18px 22px;border-bottom:3px solid #f5b841;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#f5b841;">Squeaky Kleaners • Contract Expiry Alert</div>
          <h2 style="margin:6px 0 0;font-size:18px;">Contract Marked Inactive After 7 Days</h2>
        </div>
        <div style="padding:20px 22px;background:#ffffff;color:#0f172a;font-size:14px;line-height:1.55;">
          <p style="margin-top:0;">Contract <strong>${c.id}</strong> was not filled or signed within <strong>7 days</strong> and has automatically been marked <strong>INACTIVE</strong>. Its signing link is now expired.</p>
          <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
            <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#475569;width:36%;"><strong>Contract ID</strong></td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;">${c.id}</td></tr>
            <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#475569;"><strong>Recipient Email</strong></td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;">${c.recipientEmail}</td></tr>
            <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#475569;"><strong>Role / Type</strong></td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;">${c.roleTitle}</td></tr>
            <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#475569;"><strong>Originally Sent</strong></td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;">${sentDateLabel}</td></tr>
            <tr><td style="padding:6px 0;color:#475569;"><strong>Status</strong></td><td style="padding:6px 0;color:#be123c;font-weight:700;">INACTIVE (Link Expired — Resend Required)</td></tr>
          </table>
          <a href="${contractsUrl}" style="display:inline-block;background:#0a6c7a;color:#ffffff;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:13px;">Open Contracts to Resend &rarr;</a>
        </div>
      </div>
    `;

    try {
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: "info@squeakykleaners.com.au",
        eventType: "CONTRACT_EXPIRED_INACTIVE",
        title: subject,
        message: text,
        html,
        entityType: "CONTRACT",
        entityId: c.id,
        senderProfile: "SALES",
      });
    } catch {
      // Non-fatal: contract is already marked INACTIVE
    }
  }

  return count;
}
