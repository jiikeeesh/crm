import tls from "node:tls";
import {
  buildItemizedQuoteRows,
  cleanDisplayExtraNote,
  cleanDisplayTiming,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
import {
  isSquareSandboxMode,
  SQUARE_SANDBOX_EMAIL_BANNER_HTML,
  SQUARE_SANDBOX_TEXT_NOTICE,
} from "@/lib/square-mode";
import { resolveServiceTerms } from "@/lib/service-terms";

export type TitanSenderProfile = "SALES" | "INFO" | "NOREPLY";

export interface TitanEmailAttachment {
  filename: string;
  contentType: string;
  base64: string;
}

interface TitanEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  senderProfile?: TitanSenderProfile;
  attachments?: TitanEmailAttachment[];
}

interface TitanEmailResult {
  ok: boolean;
  response: string;
}

export function isTitanSmtpConfigured(
  profile: TitanSenderProfile = "SALES"
): boolean {
  if (profile === "NOREPLY") {
    return Boolean(
      (process.env.HOSTINGER_MAIL_API_KEY &&
        process.env.HOSTINGER_MAILBOX_ID) ||
        (process.env.TITAN_NOREPLY_USER && process.env.TITAN_NOREPLY_PASS) ||
        (process.env.TITAN_SMTP_USER && process.env.TITAN_SMTP_PASS)
    );
  }
  if (profile === "INFO") {
    return Boolean(
      (process.env.TITAN_INFO_USER && process.env.TITAN_INFO_PASS) ||
        (process.env.TITAN_SMTP_USER && process.env.TITAN_SMTP_PASS)
    );
  }
  return Boolean(process.env.TITAN_SMTP_USER && process.env.TITAN_SMTP_PASS);
}

async function sendHostingerMailApi(
  input: TitanEmailInput
): Promise<TitanEmailResult> {
  const apiKey = (process.env.HOSTINGER_MAIL_API_KEY || "").trim();
  const mailboxId = (process.env.HOSTINGER_MAILBOX_ID || "").trim();
  const displayName = (
    process.env.TITAN_NOREPLY_FROM_NAME || "Squeaky Kleaners CRM"
  ).trim();

  const recipient = input.to.trim();
  if (!recipient || !recipient.includes("@")) {
    return { ok: false, response: "Invalid recipient email address." };
  }

  try {
    const res = await fetch(
      `https://api.mail.hostinger.com/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          to: [recipient],
          displayName,
          subject: input.subject,
          text: input.text,
          ...(input.html ? { html: input.html } : {}),
        }),
      }
    );

    if (!res.ok) {
      const errBody = (await res.text()).slice(0, 240);
      return {
        ok: false,
        response: `Hostinger Mail API HTTP ${res.status}: ${errBody}`,
      };
    }

    return {
      ok: true,
      response: `Hostinger Mail API HTTP ${res.status} (no-reply@squeakycrm.com)`,
    };
  } catch (err) {
    return {
      ok: false,
      response: `Hostinger Mail API error: ${err instanceof Error ? err.message : "Network error"}`,
    };
  }
}

function encodeBase64Utf8(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

function encodeHeaderUtf8(value: string): string {
  // RFC 2047 UTF-8 Base64 encoding when non-ASCII characters are present
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value.replace(/[\r\n]+/g, " ");
  }
  return `=?UTF-8?B?${encodeBase64Utf8(value.replace(/[\r\n]+/g, " "))}?=`;
}

function dotStuff(body: string): string {
  return body
    .replace(/\r?\n/g, "\r\n")
    .replace(/(^|\r\n)\./g, "$1..");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapBase64Lines(b64: string): string {
  return b64.replace(/\s+/g, "").replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

function buildMimeMessage(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: TitanEmailAttachment[];
}): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const altBoundary = `sk_alt_${Date.now()}_${rand}`;
  const mixBoundary = `sk_mix_${Date.now()}_${rand}`;
  const domain = params.fromAddress.split("@")[1] || "squeakykleaners.com.au";
  const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@${domain}>`;
  const dateHeader = new Date().toUTCString();

  const headers = [
    `From: "${params.fromName.replace(/"/g, "")}" <${params.fromAddress}>`,
    `To: <${params.to}>`,
    `Reply-To: <${params.fromAddress}>`,
    `Subject: ${encodeHeaderUtf8(params.subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
  ];

  const hasAttachments = Boolean(
    params.attachments && params.attachments.length > 0
  );

  if (hasAttachments && params.attachments) {
    headers.push(`Content-Type: multipart/mixed; boundary="${mixBoundary}"`);
    const bodyPart = params.html
      ? [
          `--${mixBoundary}`,
          `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
          ``,
          `--${altBoundary}`,
          `Content-Type: text/plain; charset="UTF-8"`,
          `Content-Transfer-Encoding: base64`,
          ``,
          wrapBase64Lines(encodeBase64Utf8(params.text)),
          `--${altBoundary}`,
          `Content-Type: text/html; charset="UTF-8"`,
          `Content-Transfer-Encoding: base64`,
          ``,
          wrapBase64Lines(encodeBase64Utf8(params.html)),
          `--${altBoundary}--`,
        ]
      : [
          `--${mixBoundary}`,
          `Content-Type: text/plain; charset="UTF-8"`,
          `Content-Transfer-Encoding: base64`,
          ``,
          wrapBase64Lines(encodeBase64Utf8(params.text)),
        ];

    const attachmentParts = params.attachments.flatMap((att) => {
      const safeName = att.filename.replace(/["\r\n]/g, "");
      return [
        `--${mixBoundary}`,
        `Content-Type: ${att.contentType}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        `Content-Transfer-Encoding: base64`,
        ``,
        wrapBase64Lines(att.base64),
      ];
    });

    return `${headers.join("\r\n")}\r\n\r\n${[...bodyPart, ...attachmentParts, `--${mixBoundary}--`].join("\r\n")}`;
  }

  if (params.html) {
    headers.push(
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`
    );
    const parts = [
      `--${altBoundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64Lines(encodeBase64Utf8(params.text)),
      `--${altBoundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      wrapBase64Lines(encodeBase64Utf8(params.html)),
      `--${altBoundary}--`,
    ];
    return `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  }

  headers.push(
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`
  );
  return `${headers.join("\r\n")}\r\n\r\n${wrapBase64Lines(encodeBase64Utf8(params.text))}`;
}

/**
 * Sends an email via Titan Email SMTP over implicit SSL/TLS (smtp.titan.email:465).
 * Uses node:tls directly so it works in both Next.js Node.js and Cloudflare Workers (nodejs_compat).
 */
export async function sendTitanEmail(
  input: TitanEmailInput
): Promise<TitanEmailResult> {
  let hostingerFallbackNote: string | null = null;

  // Use Hostinger Mail HTTPS API for no-reply@squeakycrm.com (works natively on Cloudflare Workers)
  if (
    input.senderProfile === "NOREPLY" &&
    process.env.HOSTINGER_MAIL_API_KEY &&
    process.env.HOSTINGER_MAILBOX_ID
  ) {
    const hostingerRes = await sendHostingerMailApi(input);
    if (hostingerRes.ok) {
      return hostingerRes;
    }
    // If Hostinger Mail API rate-limits Cloudflare's shared IP (HTTP 429) or transiently fails,
    // automatically fall back to Titan SMTP (info@ or sales@) so delivery still succeeds.
    const hasTitanFallback = Boolean(
      (process.env.TITAN_INFO_USER && process.env.TITAN_INFO_PASS) ||
        (process.env.TITAN_SMTP_USER && process.env.TITAN_SMTP_PASS)
    );
    if (!hasTitanFallback) {
      return hostingerRes;
    }
    hostingerFallbackNote = hostingerRes.response;
  }

  const useNoReply =
    !hostingerFallbackNote &&
    input.senderProfile === "NOREPLY" &&
    Boolean(process.env.TITAN_NOREPLY_USER && process.env.TITAN_NOREPLY_PASS);
  const useInfo =
    (input.senderProfile === "INFO" || Boolean(hostingerFallbackNote)) &&
    Boolean(process.env.TITAN_INFO_USER && process.env.TITAN_INFO_PASS);

  const host = (
    useNoReply
      ? process.env.TITAN_NOREPLY_HOST || "smtp.hostinger.com"
      : useInfo
        ? process.env.TITAN_INFO_HOST || "smtp.titan.email"
        : process.env.TITAN_SMTP_HOST || "smtp.titan.email"
  ).trim();
  const port = Number(
    useNoReply
      ? process.env.TITAN_NOREPLY_PORT || 465
      : useInfo
        ? process.env.TITAN_INFO_PORT || 465
        : process.env.TITAN_SMTP_PORT || 465
  );
  const user = (
    useNoReply
      ? process.env.TITAN_NOREPLY_USER || ""
      : useInfo
        ? process.env.TITAN_INFO_USER || ""
        : process.env.TITAN_SMTP_USER || ""
  ).trim();
  const pass = useNoReply
    ? process.env.TITAN_NOREPLY_PASS || ""
    : useInfo
      ? process.env.TITAN_INFO_PASS || ""
      : process.env.TITAN_SMTP_PASS || "";
  const fromName = (
    useNoReply
      ? process.env.TITAN_NOREPLY_FROM_NAME || "Squeaky Kleaners CRM"
      : useInfo
        ? process.env.TITAN_INFO_FROM_NAME || "Squeaky Kleaners"
        : process.env.TITAN_FROM_NAME || "Squeaky Kleaners"
  ).trim();

  if (!user || !pass) {
    return {
      ok: false,
      response: "Titan SMTP credentials not configured (TITAN_SMTP_USER / TITAN_SMTP_PASS).",
    };
  }

  const recipient = input.to.trim();
  if (!recipient || !recipient.includes("@")) {
    return { ok: false, response: "Invalid recipient email address." };
  }

  return new Promise<TitanEmailResult>((resolve) => {
    let settled = false;
    const finish = (result: TitanEmailResult) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const socket = tls.connect({
      host,
      port,
      servername: host,
      rejectUnauthorized: true,
    });

    socket.setTimeout(12_000, () => {
      finish({ ok: false, response: `Titan SMTP timeout connecting to ${host}:${port}` });
    });

    socket.on("error", (err) => {
      finish({ ok: false, response: `Titan SMTP error: ${err.message}` });
    });

    let buffer = "";
    let waitResolve: ((res: { code: number; text: string }) => void) | null = null;
    let waitReject: ((err: Error) => void) | null = null;

    const tryConsumeResponse = () => {
      if (!waitResolve) return;
      const lines = buffer.split("\r\n");
      // Keep incomplete trailing fragment in buffer
      const remainder = lines.pop() ?? "";
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const match = /^(\d{3})([ -])(.*)$/.exec(line);
        if (match && match[2] === " ") {
          const code = Number(match[1]);
          const fullText = lines.slice(0, i + 1).join(" | ");
          buffer = [...lines.slice(i + 1), remainder].join("\r\n");
          const fn = waitResolve;
          waitResolve = null;
          waitReject = null;
          fn({ code, text: fullText });
          return;
        }
      }
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      tryConsumeResponse();
    });

    socket.on("close", () => {
      if (waitReject) {
        const fn = waitReject;
        waitResolve = null;
        waitReject = null;
        fn(new Error("SMTP connection closed unexpectedly"));
      }
    });

    const readResponse = (): Promise<{ code: number; text: string }> =>
      new Promise((res, rej) => {
        waitResolve = res;
        waitReject = rej;
        tryConsumeResponse();
      });

    const sendCommand = async (
      cmd: string,
      expectedCodes: number[]
    ): Promise<{ code: number; text: string }> => {
      socket.write(`${cmd}\r\n`);
      const resp = await readResponse();
      if (!expectedCodes.includes(resp.code)) {
        throw new Error(`SMTP ${resp.code}: ${resp.text}`);
      }
      return resp;
    };

    socket.once("secureConnect", async () => {
      try {
        const greeting = await readResponse();
        if (greeting.code !== 220) {
          throw new Error(`Unexpected SMTP greeting ${greeting.code}: ${greeting.text}`);
        }

        const ehloDomain = user.split("@")[1] || "squeakykleaners.com.au";
        await sendCommand(`EHLO ${ehloDomain}`, [250]);
        await sendCommand("AUTH LOGIN", [334]);
        await sendCommand(encodeBase64Utf8(user), [334]);
        await sendCommand(encodeBase64Utf8(pass), [235]);
        await sendCommand(`MAIL FROM:<${user}>`, [250]);
        await sendCommand(`RCPT TO:<${recipient}>`, [250, 251]);
        await sendCommand("DATA", [354]);

        const mime = buildMimeMessage({
          fromAddress: user,
          fromName,
          to: recipient,
          subject: input.subject,
          text: input.text,
          html: input.html,
          attachments: input.attachments,
        });

        socket.write(`${dotStuff(mime)}\r\n.\r\n`);
        const dataResp = await readResponse();
        if (dataResp.code !== 250) {
          throw new Error(`SMTP DATA rejected (${dataResp.code}): ${dataResp.text}`);
        }

        try {
          socket.write("QUIT\r\n");
        } catch {
          // ignore
        }

        finish({ ok: true, response: `Titan SMTP 250 OK (${host})` });
      } catch (err) {
        finish({
          ok: false,
          response: err instanceof Error ? err.message : "Titan SMTP send failed",
        });
      }
    });
  });
}

const CRM_LOGO_URL = "https://squeakycrm.com/logo.png";

function wrapBrandedHtml(
  title: string,
  badge: string,
  bodyHtml: string,
  options?: { isNoReply?: boolean; fromAdministrative?: boolean }
): string {
  const footerLine = options?.isNoReply
    ? `This is an automated no-reply email. Need help? Contact <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.`
    : `Need help or want to reschedule? Contact <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.`;

  const adminLine = options?.fromAdministrative
    ? `<div style="font-weight:700;color:#07222b;margin-bottom:6px;">From Administrative &mdash; Squeaky Kleaners Pty Ltd</div>`
    : "";

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f3f8f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#07222b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid #cde0e3;">
          <tr>
            <td style="height:4px;line-height:4px;font-size:4px;background-color:#f5b841;">&nbsp;</td>
          </tr>
          <tr>
            <td style="background:#07222b;padding:20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td width="56" valign="middle" style="padding-right:12px;">
                    <img src="${CRM_LOGO_URL}" alt="Squeaky Kleaners" width="48" height="48" style="display:block;width:48px;height:48px;border:0;outline:none;border-radius:10px;" />
                  </td>
                  <td valign="middle">
                    <div style="font-size:18px;font-weight:800;color:#f5b841;letter-spacing:-0.02em;line-height:1.2;">Squeaky Kleaners</div>
                    <div style="font-size:12px;color:#9ed6e0;margin-top:3px;">${escapeHtml(badge)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:20px;color:#07222b;">${escapeHtml(title)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#f3f8f8;padding:18px 28px;border-top:1px solid #d9e7e9;font-size:12px;color:#475569;line-height:1.65;">
              ${adminLine}
              <div>${footerLine}</div>
              <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2eef0;font-size:11.5px;color:#64748b;">
                <strong style="color:#07222b;">Squeaky Kleaners Pty Ltd</strong> &bull; Greater Sydney, NSW, Australia<br/>
                Phone: <a href="tel:0290703139" style="color:#0a6c7a;text-decoration:none;font-weight:600;">02 9070 3139</a> &bull;
                Web: <a href="https://squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">squeakykleaners.com.au</a> &bull;
                Email: <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildCleanerAssignedEmail(params: {
  customerName: string;
  jobId: string;
  cleanerName: string;
  cleanerPhone?: string | null;
  serviceType: string;
  scheduledDate: string;
  scheduledTime?: string | null;
  serviceAddress: string;
}): { subject: string; text: string; html: string } {
  const when = params.scheduledTime
    ? `${params.scheduledDate} at ${params.scheduledTime}`
    : params.scheduledDate;

  const subject = `Cleaner Assigned for Your Booking (${params.jobId}) — Squeaky Kleaners`;
  const text = [
    `Hi ${params.customerName},`,
    ``,
    `Great news! Your cleaner has been assigned and confirmed for your upcoming Squeaky Kleaners booking.`,
    ``,
    `Booking Reference: ${params.jobId}`,
    `Assigned Cleaner: ${params.cleanerName}`,
    ...(params.cleanerPhone ? [`Cleaner Contact: ${params.cleanerPhone}`] : []),
    `Service: ${params.serviceType}`,
    `Date & Time: ${when}`,
    `Address: ${params.serviceAddress}`,
    ``,
    `If you have any access instructions or questions, please reply directly to this email.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      Great news! Your cleaner has been assigned and confirmed for your upcoming cleaning service.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#64748B;">Booking ID</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#046BD2;">${escapeHtml(params.jobId)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Assigned Cleaner</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;">${escapeHtml(params.cleanerName)}</td></tr>
      ${params.cleanerPhone ? `<tr><td style="padding:5px 0;color:#64748B;">Cleaner Contact</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0F1F38;">${escapeHtml(params.cleanerPhone)}</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#64748B;">Service</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.serviceType)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Scheduled</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(when)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Address</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.serviceAddress)}</td></tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Please reply to this email if you need to share parking or entry instructions before arrival.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml("Your Cleaner Is Assigned", "Booking Confirmation", bodyHtml),
  };
}

export function buildPaymentReceivedEmail(params: {
  customerName: string;
  jobId?: string | null;
  leadId?: string | null;
  serviceType?: string | null;
  notes?: string | null;
  amount: number;
  jobTotal?: number | null;
  paymentKind: string;
  paymentMethod: string;
  reference?: string | null;
  cleanerName?: string | null;
}): { subject: string; text: string; html: string } {
  const refCode = params.jobId || params.leadId || "Squeaky Kleaners";
  const subtotalExGst = Number((params.amount / 1.1).toFixed(2));
  const gstPortion = Number((params.amount - subtotalExGst).toFixed(2));
  const amountFormatted = `A$${params.amount.toFixed(2)}`;
  const kindLabel =
    params.paymentKind === "DEPOSIT" ? "Booking Deposit" : "Service Payment";
  const isHandCash =
    params.paymentMethod === "CASH_TO_CLEANER" ||
    params.paymentMethod === "HAND_CASH" ||
    params.paymentMethod === "CASH_TO_COMPANY";
  const methodLabel =
    params.paymentMethod === "CASH_TO_CLEANER" || params.paymentMethod === "HAND_CASH"
      ? "Hand Cash (Paid to Cleaner)"
      : params.paymentMethod === "CASH_TO_COMPANY"
        ? "Hand Cash (Paid to Company)"
        : "Online Payment";

  const sandboxMode = isSquareSandboxMode();
  const baseSubject = isHandCash
    ? `Hand Cash Payment Confirmation (${amountFormatted} incl. GST) — ${refCode} | Squeaky Kleaners`
    : `Payment Received (${amountFormatted} incl. GST) — ${refCode} | Squeaky Kleaners`;
  const subject = sandboxMode ? `[SANDBOX TEST] ${baseSubject}` : baseSubject;

  const disputeSubject = encodeURIComponent(
    `Hand Cash Payment Issue — ${refCode} (${amountFormatted})`
  );
  const disputeBody = encodeURIComponent(
    `Hi Squeaky Kleaners,\n\nI received a hand cash confirmation email for ${refCode} (${amountFormatted}), however I did NOT pay this cash amount / the amount is incorrect.\n\nActual amount paid (if any): \nNotes: `
  );
  const disputeMailto = `mailto:info@squeakykleaners.com.au?subject=${disputeSubject}&body=${disputeBody}`;

  const scope = parseQuoteScopeDetails(params.notes);
  const displayTiming = cleanDisplayTiming(scope.timing, null, scope.parking);
  const displayExtra = cleanDisplayExtraNote(scope.extra, null);
  const scopeTextLines = [
    ...(params.serviceType ? [`Service: ${params.serviceType}`] : []),
    ...(scope.websiteRef ? [`Website Ref: ${scope.websiteRef}`] : []),
    ...(scope.items.length > 0 ? [`Items: ${scope.items.join(", ")}`] : []),
    ...(displayTiming ? [`Timing: ${displayTiming}`] : []),
    ...(displayExtra ? [`Additional Notes: ${displayExtra}`] : []),
    ...(scope.plainNote ? [`Service Details: ${scope.plainNote}`] : []),
    ...(params.jobTotal && params.jobTotal > 0
      ? [`Overall Job Total (incl. GST): A$${params.jobTotal.toFixed(2)} AUD`]
      : []),
  ];

  const text = [
    `Hi ${params.customerName},`,
    ``,
    isHandCash
      ? `Our team has recorded a Hand Cash payment of ${amountFormatted} AUD for your Squeaky Kleaners service${params.cleanerName ? ` (collected by ${params.cleanerName})` : ""}. Your official Paid Tax Invoice PDF is attached.`
      : `Thank you! We have received your payment for your Squeaky Kleaners service. Your official Paid Tax Invoice PDF is attached.`,
    ``,
    `Reference: ${refCode}`,
    ...scopeTextLines,
    `Service Price (ex. GST): A$${subtotalExGst.toFixed(2)}`,
    `GST (10%): + A$${gstPortion.toFixed(2)}`,
    `Final Total Paid (incl. GST): ${amountFormatted} AUD`,
    `Payment Type: ${kindLabel}`,
    `Method: ${methodLabel}`,
    params.cleanerName ? `Collected By: ${params.cleanerName}` : null,
    params.reference ? `Receipt / Ref: ${params.reference}` : null,
    ...(isHandCash
      ? [
          ``,
          `PLEASE CONFIRM YOUR HAND CASH PAYMENT:`,
          `- If you paid ${amountFormatted} in hand cash, no action is needed — please keep this email & attached PDF as your receipt.`,
          `- If you did NOT pay this hand cash (or paid a different amount), please reply immediately to info@squeakykleaners.com.au or call 02 9070 3139 right away.`,
        ]
      : [``, `Please keep this email as your payment confirmation.`]),
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const handCashConfirmHtml = isHandCash
    ? `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
      <tr>
        <td style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.6;color:#78350f;">
          <div style="font-weight:800;color:#92400e;margin-bottom:6px;">Please Confirm Your Hand Cash Payment</div>
          <p style="margin:0 0 8px;">
            Our records show you paid <strong>${escapeHtml(amountFormatted)} AUD in Hand Cash</strong>${params.cleanerName ? ` to <strong>${escapeHtml(params.cleanerName)}</strong>` : ""}.
          </p>
          <ul style="margin:0 0 12px;padding-left:18px;">
            <li><strong>Yes, I paid this cash:</strong> No action is needed &mdash; keep this email &amp; attached Paid Tax Invoice PDF for your records.</li>
            <li><strong>No, I did NOT pay this cash (or paid a different amount):</strong> Please notify us immediately so our office can investigate right away.</li>
          </ul>
          <a href="${disputeMailto}" style="display:inline-block;padding:9px 16px;background:#b91c1c;color:#ffffff;font-size:12px;font-weight:700;text-decoration:none;border-radius:8px;">
            Report Cash Issue / Didn&rsquo;t Pay Cash &rarr;
          </a>
          <span style="display:inline-block;margin-left:10px;font-size:12px;color:#78350f;">
            or call <a href="tel:0290703139" style="color:#0a6c7a;font-weight:700;text-decoration:none;">02 9070 3139</a>
          </span>
        </td>
      </tr>
    </table>`
    : "";

  const bodyHtml = `
    ${sandboxMode ? SQUARE_SANDBOX_EMAIL_BANNER_HTML : ""}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        isHandCash
          ? `Our cleaner has recorded a <strong>Hand Cash payment of ${escapeHtml(amountFormatted)} AUD</strong> for your Squeaky Kleaners service. Your <strong>official Paid Tax Invoice PDF is attached</strong>, and your receipt summary is below:`
          : `Thank you! We have received your payment. Your <strong>official Paid Tax Invoice PDF is attached</strong>, and your receipt summary is below:`
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:13px;">
      ${params.serviceType ? `<tr><td style="padding:5px 0;color:#475569;">Service</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;">${escapeHtml(params.serviceType)}</td></tr>` : ""}
      ${scope.websiteRef ? `<tr><td style="padding:5px 0;color:#475569;">Website Ref</td><td style="padding:5px 0;font-family:monospace;font-weight:600;text-align:right;color:#0F1F38;">${escapeHtml(scope.websiteRef)}</td></tr>` : ""}
      ${scope.items.length > 0 ? `<tr><td style="padding:5px 0;color:#475569;vertical-align:top;">Items Included</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0F1F38;">${escapeHtml(scope.items.join(", "))}</td></tr>` : ""}
      ${scope.timing ? `<tr><td style="padding:5px 0;color:#475569;">Timing</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0F1F38;">${escapeHtml(scope.timing)}</td></tr>` : ""}
      ${params.jobTotal && params.jobTotal > 0 ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #DCFCE7;">Overall Job Total (incl. GST)</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;border-top:1px solid #DCFCE7;">A$${params.jobTotal.toFixed(2)} AUD</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #DCFCE7;">Payment Amount (ex. GST)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0F1F38;border-top:1px solid #DCFCE7;">A$${subtotalExGst.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">GST (10%)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0F1F38;">+ A$${gstPortion.toFixed(2)}</td></tr>
      <tr><td style="padding:6px 0;color:#166534;font-weight:700;border-top:1px solid #BBF7D0;">Final Total Paid (incl. GST)</td><td style="padding:6px 0;font-weight:800;font-size:16px;text-align:right;color:#15803D;border-top:1px solid #BBF7D0;">${escapeHtml(amountFormatted)} AUD</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #DCFCE7;">Booking / Reference</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;border-top:1px solid #DCFCE7;">${escapeHtml(refCode)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">Payment Type</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(kindLabel)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">Method</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(methodLabel)}</td></tr>
      ${
        params.cleanerName
          ? `<tr><td style="padding:5px 0;color:#475569;">Collected By</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.cleanerName)}</td></tr>`
          : ""
      }
      ${
        params.reference
          ? `<tr><td style="padding:5px 0;color:#475569;">Transaction Ref</td><td style="padding:5px 0;font-family:monospace;font-weight:600;text-align:right;">${escapeHtml(params.reference)}</td></tr>`
          : ""
      }
    </table>
    ${handCashConfirmHtml}
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Thank you for choosing Squeaky Kleaners. Please keep this email for your records.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      isHandCash ? "Hand Cash Payment Confirmation" : "Payment Received",
      isHandCash ? "Cash Payment Verification" : "Payment Confirmation",
      bodyHtml
    ),
  };
}

export function buildTemporaryPasswordEmail(params: {
  name: string;
  email: string;
  username?: string | null;
  staffCode?: string | null;
  temporaryPassword: string;
  reason: "NEW_ACCOUNT" | "PASSWORD_RESET";
  resetByName?: string;
}): { subject: string; text: string; html: string } {
  const isReset = params.reason === "PASSWORD_RESET";
  const crmLoginUrl = "https://squeakycrm.com/";
  const subject = isReset
    ? "Your Squeaky Kleaners CRM Password Has Been Reset"
    : "Welcome to Squeaky Kleaners CRM — Your Temporary Login";

  const preheaderText = isReset
    ? "Your Squeaky Kleaners CRM password has been reset. Sign in and update your temporary password."
    : "Your Squeaky Kleaners CRM staff account is ready. Sign in and update your temporary password.";

  const greetingName = params.name.trim() || "there";
  const text = [
    `Hi ${greetingName},`,
    ``,
    isReset
      ? `Your Squeaky Kleaners CRM password was reset${params.resetByName ? ` by ${params.resetByName}` : ""}.`
      : `Your Squeaky Kleaners CRM staff account has been created. Here are your login details:`,
    ``,
    `Name: ${params.name}`,
    params.username ? `Username: ${params.username}` : null,
    `Email: ${params.email}`,
    params.staffCode ? `Staff Code: ${params.staffCode}` : null,
    `Temporary Password: ${params.temporaryPassword}`,
    ``,
    `Sign In to Squeaky CRM: ${crmLoginUrl}`,
    ``,
    `FIRST-LOGIN REQUIREMENT: For security, you must change this temporary password immediately after signing in. Do not share your login credentials with anyone.`,
    ``,
    `This is an automated no-reply email. Having trouble signing in? Contact sales@squeakykleaners.com.au.`,
    `Squeaky Kleaners • Greater Sydney, Australia`,
  ]
    .filter(Boolean)
    .join("\n");

  const monoFont =
    "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,Courier,monospace";

  const credentialRows: string[] = [
    `<tr>
      <td style="padding:11px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0;width:42%;">Name</td>
      <td style="padding:11px 16px;font-size:13px;font-weight:700;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.name)}</td>
    </tr>`,
  ];

  if (params.username) {
    credentialRows.push(`<tr>
      <td style="padding:11px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0;">Username</td>
      <td style="padding:11px 16px;font-size:13px;font-family:${monoFont};font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;">${escapeHtml(params.username)}</td>
    </tr>`);
  }

  credentialRows.push(`<tr>
    <td style="padding:11px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #e2e8f0;">Email</td>
    <td style="padding:11px 16px;font-size:13px;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #e2e8f0;word-break:break-all;">${escapeHtml(params.email)}</td>
  </tr>`);

  if (params.staffCode) {
    credentialRows.push(`<tr>
      <td style="padding:11px 16px;font-size:13px;color:#64748b;border-bottom:1px solid #d9e7e9;">Staff Code</td>
      <td style="padding:11px 16px;text-align:right;border-bottom:1px solid #d9e7e9;">
        <span style="display:inline-block;padding:3px 10px;background:#e9f6f8;border:1px solid #9ed6e0;border-radius:999px;font-family:${monoFont};font-size:12px;font-weight:700;color:#0a6c7a;user-select:all;-webkit-user-select:all;">${escapeHtml(params.staffCode)}</span>
      </td>
    </tr>`);
  }

  credentialRows.push(`<tr>
    <td style="padding:12px 16px;font-size:13px;color:#64748b;vertical-align:top;">Temporary Password</td>
    <td style="padding:12px 16px;text-align:right;">
      <span style="display:inline-block;padding:6px 14px;background:#ffffff;border:1.5px solid #0a6c7a;border-radius:8px;font-family:${monoFont};font-size:15px;font-weight:700;color:#07222b;letter-spacing:0.04em;user-select:all;-webkit-user-select:all;cursor:text;">${escapeHtml(params.temporaryPassword)}</span>
      <div style="font-size:11px;color:#0a6c7a;margin-top:5px;font-weight:600;">Tap or click password to select &amp; copy</div>
    </td>
  </tr>`);

  const heading = isReset
    ? "Temporary Password Issued"
    : "Welcome to Squeaky Kleaners CRM";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f8f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#07222b;-webkit-font-smoothing:antialiased;">
  <!-- Hidden Inbox Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f3f8f8;">
    ${escapeHtml(preheaderText)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f8f8;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #cde0e3;border-radius:14px;overflow:hidden;">
          <!-- 4px Kangaroo Gold Top Accent Bar -->
          <tr>
            <td style="height:4px;line-height:4px;font-size:4px;background-color:#f5b841;">&nbsp;</td>
          </tr>

          <!-- Deep Midnight Teal Header (Matches Logo & CRM Sidebar) -->
          <tr>
            <td style="background-color:#07222b;padding:20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td width="56" valign="middle" style="padding-right:12px;">
                    <img src="${CRM_LOGO_URL}" alt="Squeaky Kleaners" width="48" height="48" style="display:block;width:48px;height:48px;border:0;outline:none;border-radius:10px;" />
                  </td>
                  <td align="left" valign="middle">
                    <div style="font-size:19px;font-weight:800;color:#f5b841;letter-spacing:-0.02em;line-height:1.2;">Squeaky Kleaners</div>
                    <div style="font-size:12px;color:#9ed6e0;margin-top:4px;font-weight:500;">Staff Account Security</div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 11px;background-color:#0e3642;border:1px solid #1a5263;border-radius:999px;font-size:11px;font-weight:600;color:#f5b841;letter-spacing:0.02em;">CRM Portal</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px;font-size:21px;font-weight:800;color:#07222b;letter-spacing:-0.02em;line-height:1.3;">${escapeHtml(heading)}</h1>

              <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">
                Hi <strong style="color:#07222b;">${escapeHtml(params.name)}</strong>,
              </p>

              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
                ${
                  isReset
                    ? `Your Squeaky Kleaners CRM password has been reset${params.resetByName ? ` by <strong style="color:#07222b;">${escapeHtml(params.resetByName)}</strong>` : ""}. Use the temporary credentials below to sign back in:`
                    : `Your Squeaky Kleaners CRM staff account is ready. Use the temporary credentials below to sign in to the portal:`
                }
              </p>

              <!-- Credentials Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;border-collapse:separate;margin-bottom:22px;">
                ${credentialRows.join("\n")}
              </table>

              <!-- Primary CTA Button (Logo Australian Teal) -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
                <tr>
                  <td align="center">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
                          <a href="${crmLoginUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
                            Sign In to Squeaky CRM &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Fallback Text Link -->
              <p style="margin:0 0 22px;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
                Or copy this link into your browser:
                <a href="${crmLoginUrl}" target="_blank" rel="noopener noreferrer" style="color:#0a6c7a;text-decoration:underline;word-break:break-all;">${crmLoginUrl}</a>
              </p>

              <!-- Security Warning Banner -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:8px;">
                <tr>
                  <td style="padding:12px 14px;font-size:13px;line-height:1.55;color:#92400e;">
                    <strong style="color:#78350f;">First-Login Requirement:</strong> For your security, you must change this temporary password immediately after signing in. Please keep your credentials private and do not share them with anyone.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- No-Reply Staff Footer -->
          <tr>
            <td style="background-color:#f3f8f8;padding:18px 28px;border-top:1px solid #d9e7e9;font-size:12px;line-height:1.65;color:#475569;">
              <div style="font-weight:700;color:#07222b;margin-bottom:6px;">
                From Administrative &mdash; Squeaky Kleaners Pty Ltd
              </div>
              <div>
                This is an automated no-reply email. Having trouble signing in? Contact
                <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.
              </div>
              <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2eef0;font-size:11.5px;color:#64748b;">
                <strong style="color:#07222b;">Squeaky Kleaners Pty Ltd</strong> &bull; Greater Sydney, NSW, Australia<br/>
                Phone: <a href="tel:0290703139" style="color:#0a6c7a;text-decoration:none;font-weight:600;">02 9070 3139</a> &bull;
                Web: <a href="https://squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">squeakykleaners.com.au</a> &bull;
                Email: <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    text,
    html,
  };
}

export function buildPaymentRequestEmail(params: {
  customerName: string;
  refTag: string;
  linkId: string;
  purpose: string;
  amount: number;
  serviceType?: string | null;
  serviceAddress?: string | null;
  quotedTotal?: number | null;
  notes?: string | null;
  priorPayments?: {
    kind: string;
    method: string;
    amount: number;
    paidAt?: string | null;
    reference?: string | null;
  }[];
  paymentUrlOrDetails: string;
  provider: string;
}): { subject: string; text: string; html: string } {
  const isDeposit = params.purpose.toUpperCase() === "DEPOSIT";
  const amountFormatted = `A$${params.amount.toFixed(2)}`;
  const dueExGst = Number((params.amount / 1.1).toFixed(2));
  const dueGst = Number((params.amount - dueExGst).toFixed(2));
  const isClickableUrl =
    params.paymentUrlOrDetails.startsWith("http://") ||
    params.paymentUrlOrDetails.startsWith("https://");

  const scope = parseQuoteScopeDetails(params.notes);
  const overallTotal =
    params.quotedTotal && params.quotedTotal > 0 ? params.quotedTotal : 0;
  const overallExGst =
    overallTotal > 0 ? Number((overallTotal / 1.1).toFixed(2)) : 0;
  const overallGst =
    overallTotal > 0 ? Number((overallTotal - overallExGst).toFixed(2)) : 0;

  const lineItems =
    overallTotal > 0
      ? buildItemizedQuoteRows({
          serviceTitle: params.serviceType || "Cleaning Service",
          serviceAddress: params.serviceAddress,
          totalInclGst: overallTotal,
          scope,
        })
      : [];

  const priorPayments = (params.priorPayments || []).filter(
    (p) => Number.isFinite(Number(p.amount)) && Number(p.amount) !== 0
  );
  const totalPaidSoFar = Number(
    priorPayments.reduce((sum, p) => sum + Number(p.amount), 0).toFixed(2)
  );

  const formatPriorPaymentLabel = (p: { kind: string; method: string }) => {
    const k =
      p.kind === "DEPOSIT"
        ? "Booking Deposit"
        : p.kind === "BALANCE"
          ? "Balance Payment"
          : p.kind === "ADJUSTMENT"
            ? "Payment Adjustment"
            : "Service Payment";
    const m =
      p.method === "CASH_TO_CLEANER" || p.method === "HAND_CASH"
        ? "Hand Cash (to Cleaner)"
        : p.method === "CASH_TO_COMPANY"
          ? "Cash (to Company)"
          : p.method === "BANK_TRANSFER"
            ? "Bank Transfer (Verified)"
            : "Square Online / QR";
    return `${k} (${m})`;
  };

  const sandboxMode = isSquareSandboxMode();
  const baseSubject = isDeposit
    ? `Action Required: ${amountFormatted} Booking Deposit to Confirm Your Booking (${params.refTag}) — Squeaky Kleaners`
    : `Payment Request (${amountFormatted}) for Your Cleaning Service (${params.refTag}) — Squeaky Kleaners`;
  const subject = sandboxMode ? `[SANDBOX TEST] ${baseSubject}` : baseSubject;

  const text = [
    ...(sandboxMode ? [SQUARE_SANDBOX_TEXT_NOTICE, ``] : []),
    `Hi ${params.customerName},`,
    ``,
    isDeposit
      ? `Thank you for choosing Squeaky Kleaners! To lock in your booking, please complete your ${amountFormatted} booking deposit using the details below.`
      : `Thank you for choosing Squeaky Kleaners! Please complete your remaining balance payment of ${amountFormatted} using the details below.`,
    ``,
    `Booking / Lead Ref: ${params.refTag}`,
    `Payment Ref: ${params.linkId}`,
    ...(scope.websiteRef ? [`Website Ref: ${scope.websiteRef}`] : []),
    params.serviceType ? `Service: ${params.serviceType}` : null,
    params.serviceAddress ? `Address: ${params.serviceAddress}` : null,
    ...(scope.timing ? [`Timing: ${scope.timing}`] : []),
    ...(lineItems.length > 0
      ? [
          ``,
          `SERVICE & PRICE BREAKDOWN:`,
          ...lineItems.map(
            (li) =>
              `- ${li.qty !== "1" ? `${li.qty}x ` : ""}${li.title}: A$${li.unitExGst.toFixed(2)} ex. GST + A$${li.gst.toFixed(2)} GST = A$${li.totalInclGst.toFixed(2)}`
          ),
          `Subtotal (ex. GST): A$${overallExGst.toFixed(2)}`,
          `GST (10%): + A$${overallGst.toFixed(2)}`,
          `Overall Job Total (incl. GST): A$${overallTotal.toFixed(2)} AUD`,
        ]
      : overallTotal > 0
        ? [`Overall Job Total (incl. GST): A$${overallTotal.toFixed(2)} AUD`]
        : []),
    ...(priorPayments.length > 0
      ? [
          ``,
          `PAYMENTS ALREADY RECEIVED:`,
          ...priorPayments.map(
            (p) =>
              `- ${formatPriorPaymentLabel(p)}${p.paidAt ? ` on ${p.paidAt.slice(0, 10)}` : ""}${p.reference ? ` [Ref: ${p.reference}]` : ""}: -A$${Number(p.amount).toFixed(2)}`
          ),
          `Total Paid So Far: -A$${totalPaidSoFar.toFixed(2)} AUD`,
        ]
      : []),
    ``,
    `AMOUNT DUE NOW: ${amountFormatted} AUD (A$${dueExGst.toFixed(2)} ex. GST + A$${dueGst.toFixed(2)} GST)`,
    `Link Validity: Expires in 30 minutes`,
    ``,
    isClickableUrl
      ? `Pay Online Here (Square): ${params.paymentUrlOrDetails}`
      : `Payment Details: ${params.paymentUrlOrDetails}`,
    ``,
    `Once paid, our system automatically verifies your Square payment and sends your official Paid Tax Invoice right away.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `sales@squeakykleaners.com.au`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const qrImgUrl = isClickableUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(params.paymentUrlOrDetails)}`
    : "";

  const monoFont =
    "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,Courier,monospace";

  const paymentBlockHtml = isClickableUrl
    ? `
    <!-- Primary Square CTA Button -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 8px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td align="center" bgcolor="#0a6c7a" style="border-radius:12px;background-color:#0a6c7a;">
                <a href="${escapeHtml(params.paymentUrlOrDetails)}" target="_blank" rel="noopener noreferrer" style="display:block;padding:15px 24px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:0.01em;">
                  Pay ${escapeHtml(amountFormatted)} Securely with Square &rarr;
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding-top:8px;font-size:11.5px;color:#64748b;">
          Visa &bull; Mastercard &bull; Apple Pay &bull; Google Pay &bull; Encrypted by Square
        </td>
      </tr>
    </table>

    <!-- Clean Centered QR Code Card -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0;">
      <tr>
        <td align="center">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="background:#ffffff;border:1px solid #d9e7e9;border-radius:14px;">
            <tr>
              <td align="center" style="padding:16px 20px 10px;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#0a6c7a;margin-bottom:10px;">
                  Or Scan to Pay on Your Phone
                </div>
                <img src="${qrImgUrl}" alt="Scan QR code to pay with Square" width="164" height="164" style="display:block;width:164px;height:164px;border:0;border-radius:8px;" />
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 16px 14px;font-size:11.5px;color:#64748b;">
                Point your phone camera at the QR code
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- 30-Minute Security & Auto-Verify Notice -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0 14px;">
      <tr>
        <td style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:10px;padding:12px 14px;font-size:12px;line-height:1.55;color:#78350f;">
          <strong style="color:#92400e;">Expires in 30 minutes:</strong> For your security, this Square link &amp; QR code are valid for 30 minutes. Once paid, your booking is confirmed automatically &mdash; no receipt screenshot needed.
        </td>
      </tr>
    </table>

    <!-- Clean Single-Line Fallback Link -->
    <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Button not working?
      <a href="${escapeHtml(params.paymentUrlOrDetails)}" target="_blank" rel="noopener noreferrer" style="color:#0a6c7a;font-weight:700;text-decoration:underline;">Open Secure Square Checkout</a>
    </p>`
    : `<div style="background:#e9f6f8;border:1px solid #9ed6e0;border-radius:12px;padding:14px 16px;margin:18px 0;font-size:13px;color:#07222b;">
        <div style="font-weight:700;margin-bottom:4px;">Payment Instructions (${escapeHtml(params.provider)})</div>
        <div style="font-family:monospace;font-size:13px;word-break:break-word;">${escapeHtml(params.paymentUrlOrDetails)}</div>
      </div>`;

  const detailRows: string[] = [
    `<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Booking Ref</td>
      <td style="padding:9px 16px;font-family:${monoFont};font-weight:700;text-align:right;color:#07222b;border-bottom:1px solid #e2eef0;">${escapeHtml(params.refTag)}</td>
    </tr>`,
    `<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Payment Ref</td>
      <td style="padding:9px 16px;font-family:${monoFont};font-weight:600;text-align:right;color:#334155;border-bottom:1px solid #e2eef0;">${escapeHtml(params.linkId)}</td>
    </tr>`,
  ];

  if (scope.websiteRef) {
    detailRows.push(`<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Website Ref</td>
      <td style="padding:9px 16px;font-family:${monoFont};font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">${escapeHtml(scope.websiteRef)}</td>
    </tr>`);
  }

  if (params.serviceType) {
    detailRows.push(`<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Service</td>
      <td style="padding:9px 16px;font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">${escapeHtml(params.serviceType)}</td>
    </tr>`);
  }

  if (params.serviceAddress) {
    detailRows.push(`<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Property</td>
      <td style="padding:9px 16px;font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">${escapeHtml(params.serviceAddress)}</td>
    </tr>`);
  }

  // Itemized Service Price Breakdown (if overall total > 0)
  if (lineItems.length > 0) {
    detailRows.push(`<tr style="background:#f1f5f9;">
      <td colspan="2" style="padding:8px 16px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#0a6c7a;border-bottom:1px solid #e2eef0;">
        Itemized Service Breakdown (ex. GST)
      </td>
    </tr>`);
    for (const li of lineItems) {
      detailRows.push(`<tr>
        <td style="padding:8px 16px;color:#334155;border-bottom:1px solid #e2eef0;">
          ${li.qty !== "1" ? `${escapeHtml(li.qty)}&times; ` : ""}${escapeHtml(li.title)}
          ${li.subtitle ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(li.subtitle)}</div>` : ""}
        </td>
        <td style="padding:8px 16px;font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;vertical-align:top;">
          A$${li.unitExGst.toFixed(2)}
        </td>
      </tr>`);
    }
    detailRows.push(`<tr>
      <td style="padding:8px 16px;color:#475569;border-bottom:1px solid #e2eef0;">Subtotal (ex. GST)</td>
      <td style="padding:8px 16px;font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">A$${overallExGst.toFixed(2)}</td>
    </tr>`);
    detailRows.push(`<tr>
      <td style="padding:8px 16px;color:#475569;border-bottom:1px solid #e2eef0;">GST (10%)</td>
      <td style="padding:8px 16px;font-weight:600;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">+ A$${overallGst.toFixed(2)}</td>
    </tr>`);
    detailRows.push(`<tr>
      <td style="padding:9px 16px;color:#07222b;font-weight:700;border-bottom:1px solid #d9e7e9;">Overall Job Total (incl. GST)</td>
      <td style="padding:9px 16px;font-weight:800;text-align:right;color:#07222b;border-bottom:1px solid #d9e7e9;">A$${overallTotal.toFixed(2)} AUD</td>
    </tr>`);
  } else if (overallTotal > 0) {
    detailRows.push(`<tr>
      <td style="padding:9px 16px;color:#64748b;border-bottom:1px solid #e2eef0;">Overall Job Total (incl. GST)</td>
      <td style="padding:9px 16px;font-weight:700;text-align:right;color:#0f172a;border-bottom:1px solid #e2eef0;">A$${overallTotal.toFixed(2)} AUD</td>
    </tr>`);
  }

  // Every Prior Payment Received Breakdown (Advance Deposit, Partial, etc.)
  if (priorPayments.length > 0) {
    detailRows.push(`<tr style="background:#f0fdf4;">
      <td colspan="2" style="padding:8px 16px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#15803d;border-bottom:1px solid #dcfce7;">
        Payments Already Received
      </td>
    </tr>`);
    for (const p of priorPayments) {
      detailRows.push(`<tr style="background:#f8fff9;">
        <td style="padding:8px 16px;color:#166534;border-bottom:1px solid #dcfce7;">
          ${escapeHtml(formatPriorPaymentLabel(p))}
          ${p.paidAt || p.reference ? `<div style="font-size:11px;color:#64748b;font-family:${monoFont};margin-top:2px;">${[p.paidAt ? p.paidAt.slice(0, 10) : null, p.reference ? `Ref: ${p.reference}` : null].filter((v): v is string => Boolean(v)).map(escapeHtml).join(" &bull; ")}</div>` : ""}
        </td>
        <td style="padding:8px 16px;font-weight:700;text-align:right;color:#15803d;border-bottom:1px solid #dcfce7;vertical-align:top;">
          &minus; A$${Number(p.amount).toFixed(2)}
        </td>
      </tr>`);
    }
    detailRows.push(`<tr style="background:#f0fdf4;">
      <td style="padding:9px 16px;color:#166534;font-weight:700;border-bottom:1px solid #bbf7d0;">Total Paid So Far</td>
      <td style="padding:9px 16px;font-weight:800;text-align:right;color:#15803d;border-bottom:1px solid #bbf7d0;">&minus; A$${totalPaidSoFar.toFixed(2)} AUD</td>
    </tr>`);
  }

  const bodyHtml = `
    ${sandboxMode ? SQUARE_SANDBOX_EMAIL_BANNER_HTML : ""}
    <p style="margin:0 0 10px;font-size:15px;line-height:1.5;color:#07222b;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>,
    </p>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
      ${
        isDeposit
          ? `Thanks for choosing Squeaky Kleaners! To lock in your booking slot and assign your cleaner, please complete your <strong style="color:#07222b;">${escapeHtml(amountFormatted)} booking deposit</strong> ($100 + 10% GST).`
          : `Thanks for choosing Squeaky Kleaners! Please review your complete payment breakdown below and complete your remaining balance of <strong style="color:#07222b;">${escapeHtml(amountFormatted)}</strong>.`
      }
    </p>

    <!-- Clean Summary & Full Payment Breakdown Card -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fbfb;border:1px solid #d9e7e9;border-radius:12px;overflow:hidden;font-size:13px;">
      ${detailRows.join("")}
      <tr style="background:#e9f6f8;">
        <td style="padding:13px 16px;color:#07222b;font-weight:700;font-size:13.5px;">
          ${isDeposit ? "Booking Deposit Due Now" : "Remaining Balance Due Now"}
          <div style="font-weight:500;color:#475569;font-size:11px;margin-top:2px;">A$${dueExGst.toFixed(2)} ex. GST + A$${dueGst.toFixed(2)} GST (10%)</div>
        </td>
        <td style="padding:13px 16px;font-weight:800;font-size:19px;text-align:right;color:#0a6c7a;vertical-align:middle;">
          ${escapeHtml(amountFormatted)}
        </td>
      </tr>
    </table>

    ${paymentBlockHtml}
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      isDeposit ? "Booking Deposit Request" : "Balance Payment Request",
      "Secure Payment",
      bodyHtml
    ),
  };
}

export function buildContractRequestEmail(params: {
  name: string;
  contractId: string;
  contractUrl: string;
  roleTitle: string;
  startDate?: string | null;
  senderName?: string | null;
  isReminder?: boolean;
}): { subject: string; text: string; html: string } {
  const subject = params.isReminder
    ? `Reminder: Please Sign Your Squeaky Kleaners Contractor Agreement (${params.contractId})`
    : `Action Required: Sign Your Squeaky Kleaners Contractor Agreement (${params.contractId})`;

  const greetingName = params.name.trim() || "there";
  const text = [
    `Hi ${greetingName},`,
    ``,
    params.isReminder
      ? `This is a friendly reminder to complete your Squeaky Kleaners Sole Trader / Subcontractor Services Agreement.`
      : `Welcome to Squeaky Kleaners! Please review and sign your Sole Trader / Subcontractor Services Agreement online.`,
    ``,
    `Role: ${params.roleTitle}`,
    params.startDate ? `Start Date: ${params.startDate}` : null,
    `Reference: ${params.contractId}`,
    ``,
    `Open the contract form here: ${params.contractUrl}`,
    ``,
    `What to do:`,
    `1. Open the form link and read the agreement carefully.`,
    `2. Fill in your Full Legal Name, ABN, address, phone, and email.`,
    `3. Sign digitally and submit.`,
    ``,
    `This link is unique to you. Please do not share it. This is an automated no-reply email — for questions, contact sales@squeakykleaners.com.au.`,
    ``,
    `Squeaky Kleaners Pty Ltd \u2022 Greater Sydney, Australia`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greetingName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        params.isReminder
          ? "This is a friendly reminder to complete your <strong>Sole Trader / Subcontractor Services Agreement</strong>."
          : "Welcome to Squeaky Kleaners! Please review and sign your <strong>Sole Trader / Subcontractor Services Agreement</strong> online."
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#64748B;">Reference</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#046BD2;">${escapeHtml(params.contractId)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Role</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.roleTitle)}</td></tr>
      ${params.startDate ? `<tr><td style="padding:5px 0;color:#64748B;">Start Date</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.startDate)}</td></tr>` : ""}
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.contractUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Open Contract Form &amp; Sign &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <p style="margin:0 0 18px;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Or copy this link into your browser:<br/>
      <a href="${escapeHtml(params.contractUrl)}" style="color:#0a6c7a;word-break:break-all;">${escapeHtml(params.contractUrl)}</a>
    </p>
    <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#0f172a;">What to do</p>
    <ol style="margin:0 0 16px;padding-left:18px;font-size:13px;line-height:1.7;color:#475569;">
      <li>Open the form link and read the agreement carefully.</li>
      <li>Fill in your Full Legal Name, ABN, address, phone, and email.</li>
      <li>Sign digitally and submit.</li>
    </ol>
    <p style="margin:0;font-size:12px;line-height:1.6;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px;padding:10px 12px;">
      This link is unique to you. Please do not share it with anyone.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml("Your Contractor Agreement Is Ready", "Contract Signing", bodyHtml, { isNoReply: true }),
  };
}

export function buildContractSignedEmail(params: {
  name: string;
  contractId: string;
  contractUrl: string;
  signedAt: string;
}): { subject: string; text: string; html: string } {
  const subject = `Signed: Your Squeaky Kleaners Contractor Agreement (${params.contractId})`;

  const greetingName = params.name.trim() || "there";
  const text = [
    `Hi ${greetingName},`,
    ``,
    `Thank you \u2014 your Sole Trader / Subcontractor Services Agreement has been signed and recorded.`,
    ``,
    `Reference: ${params.contractId}`,
    `Signed: ${params.signedAt}`,
    ``,
    `View your signed contract page: ${params.contractUrl}`,
    ``,
    `Please keep this email for your records. Our team will be in touch shortly with your staff login details.`,
    ``,
    `Squeaky Kleaners Pty Ltd \u2022 Greater Sydney, Australia`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greetingName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you &mdash; your <strong>Sole Trader / Subcontractor Services Agreement</strong> has been signed and recorded.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#166534;">Reference</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#15803D;">${escapeHtml(params.contractId)}</td></tr>
      <tr><td style="padding:5px 0;color:#166534;">Signed</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.signedAt)}</td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.contractUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">View Signed Contract Page &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <p style="margin:0 0 14px;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Or copy this link into your browser:<br/>
      <a href="${escapeHtml(params.contractUrl)}" style="color:#0a6c7a;word-break:break-all;">${escapeHtml(params.contractUrl)}</a>
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Please keep this email for your records. Our team will be in touch shortly with your staff login details.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml("Contract Signed", "Contract Confirmation", bodyHtml, { isNoReply: true }),
  };
}

export function buildStripeInvoiceEmail(params: {
  customerName: string;
  invoiceNumber: string;
  invoiceId: string;
  status: string;
  total: number;
  amountDue: number;
  currency: string;
  description?: string | null;
  hostedInvoiceUrl?: string | null;
  invoicePdf?: string | null;
  jobId?: string | null;
  customMessage?: string | null;
  hasPdfAttachment?: boolean;
}) {
  const greeting = params.customerName.trim() || "Valued Customer";
  const isPaid = params.status === "PAID";
  const subtotalExGst = Number((params.total / 1.1).toFixed(2));
  const gstPortion = Number((params.total - subtotalExGst).toFixed(2));
  const amountLabel = `A$${params.total.toFixed(2)} ${params.currency}`;
  const note = (params.customMessage || "").trim();
  const subject = isPaid
    ? `Squeaky Kleaners Tax Invoice ${params.invoiceNumber} — Paid (${amountLabel} incl. GST)`
    : `Squeaky Kleaners Invoice ${params.invoiceNumber} — ${amountLabel} (incl. GST)`;

  const textLines = [
    `Hi ${greeting},`,
    ``,
    ...(note ? [note, ``] : []),
    isPaid
      ? `Thank you for your payment! Here is your official Squeaky Kleaners Tax Invoice${params.hasPdfAttachment ? " (PDF attached)" : ""}.`
      : `Please find your Squeaky Kleaners invoice below${params.hasPdfAttachment ? " (PDF attached)" : ""}.`,
    ``,
    `Invoice Number: ${params.invoiceNumber}`,
    `Square Reference: ${params.invoiceId}`,
    ...(params.jobId ? [`Job Reference: ${params.jobId}`] : []),
    ...(params.description ? [`Details: ${params.description}`] : []),
    `Status: ${params.status}`,
    `Service Price (ex. GST): A$${subtotalExGst.toFixed(2)}`,
    `GST (10%): + A$${gstPortion.toFixed(2)}`,
    `Final Total (incl. GST): ${amountLabel}`,
    ...(!isPaid && params.amountDue > 0
      ? [`Amount Due: A$${params.amountDue.toFixed(2)} ${params.currency}`]
      : []),
    ``,
    ...(params.hostedInvoiceUrl
      ? [`View / Pay Invoice Online: ${params.hostedInvoiceUrl}`]
      : []),
    ...(params.invoicePdf ? [`Download Invoice PDF: ${params.invoicePdf}`] : []),
    ``,
    `Questions? Reply to this email or contact sales@squeakykleaners.com.au or call 02 9070 3139.`,
    `Squeaky Kleaners • Greater Sydney, Australia`,
  ];

  const primaryUrl = params.hostedInvoiceUrl || params.invoicePdf || "";
  const primaryLabel = isPaid
    ? "View Official Invoice"
    : "View & Pay Invoice Online";

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    ${
      note
        ? `<div style="margin:0 0 16px;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:10px;font-size:14px;line-height:1.6;color:#1e293b;white-space:pre-line;">${escapeHtml(note)}</div>`
        : ""
    }
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        isPaid
          ? `Thank you for your payment! Your official <strong>Squeaky Kleaners</strong> Square Tax Invoice is ready below${params.hasPdfAttachment ? " and attached as a PDF" : ""}.`
          : `Please find your <strong>Squeaky Kleaners</strong> invoice details below${params.hasPdfAttachment ? " (official PDF attached)" : ""}. You can view and pay securely online via Square.`
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:6px 0;color:#475569;">Invoice Number</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.invoiceNumber)}</td></tr>
      ${params.jobId ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Job Reference</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#0a6c7a;border-top:1px solid #e2eef0;">${escapeHtml(params.jobId)}</td></tr>` : ""}
      ${params.description ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Description</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.description)}</td></tr>` : ""}
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Status</td><td style="padding:6px 0;font-weight:700;text-align:right;color:${isPaid ? "#15803d" : "#b45309"};border-top:1px solid #e2eef0;">${escapeHtml(params.status)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Service Price (ex. GST)</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${subtotalExGst.toFixed(2)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">GST (10%)</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">+ A$${gstPortion.toFixed(2)}</td></tr>
      <tr><td style="padding:8px 0 4px;color:#07222b;font-weight:700;border-top:1px solid #cde0e3;">Final Total (incl. GST)</td><td style="padding:8px 0 4px;font-size:16px;font-weight:800;text-align:right;color:#07222b;border-top:1px solid #cde0e3;">${escapeHtml(amountLabel)}</td></tr>
    </table>
    ${
      primaryUrl
        ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${primaryLabel} &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>`
        : ""
    }
    ${
      params.invoicePdf
        ? `<p style="margin:0 0 14px;font-size:13px;text-align:center;">
      <a href="${escapeHtml(params.invoicePdf)}" target="_blank" rel="noopener noreferrer" style="color:#0a6c7a;font-weight:700;text-decoration:underline;">Download Official PDF Invoice</a>
    </p>`
        : ""
    }
  `;

  return {
    subject,
    text: textLines.join("\n"),
    html: wrapBrandedHtml(
      isPaid ? "Tax Invoice (Paid)" : "Square Invoice",
      "Billing & Invoices",
      bodyHtml
    ),
  };
}

export function buildLeadQuoteInvoiceEmail(params: {
  customerName: string;
  leadId: string;
  serviceType: string;
  serviceAddress: string;
  preferredDate?: string | null;
  notes?: string | null;
  totalAmount: number;
  approvalUrl: string;
  forceSandbox?: boolean;
}) {
  const greeting = params.customerName.trim() || "Valued Customer";
  const subtotalExGst = Number((params.totalAmount / 1.1).toFixed(2));
  const gstPortion = Number((params.totalAmount - subtotalExGst).toFixed(2));
  const sandboxMode = isSquareSandboxMode(params.forceSandbox);
  const formattedTotal = `A$${params.totalAmount.toFixed(2)} AUD`;
  const baseSubject = `Squeaky Kleaners Cleaning Quote (${params.leadId}) — ${formattedTotal} (incl. GST)`;
  const subject = sandboxMode ? `[SANDBOX TEST] ${baseSubject}` : baseSubject;

  const scope = parseQuoteScopeDetails(params.notes);
  const displayTiming = cleanDisplayTiming(
    scope.timing,
    params.preferredDate,
    scope.parking
  );
  const displayExtra = cleanDisplayExtraNote(scope.extra, params.serviceAddress);
  const serviceTerms = resolveServiceTerms(params.serviceType);
  const lineItems = buildItemizedQuoteRows({
    serviceTitle: params.serviceType,
    serviceAddress: params.serviceAddress,
    totalInclGst: params.totalAmount,
    scope,
  });

  const text = [
    ...(sandboxMode ? [SQUARE_SANDBOX_TEXT_NOTICE, ``] : []),
    `Hi ${greeting},`,
    ``,
    `Thank you for enquiring with Squeaky Kleaners! Please find your official cleaning quote below (PDF attached):`,
    ``,
    `Quote Reference: ${params.leadId}`,
    ...(scope.websiteRef ? [`Website Ref: ${scope.websiteRef}`] : []),
    `Service: ${params.serviceType}`,
    `Property Address: ${params.serviceAddress}`,
    ...(params.preferredDate ? [`Preferred Date: ${params.preferredDate}`] : []),
    ...(scope.items.length > 0 ? [`Items Included: ${scope.items.join(", ")}`] : []),
    ...(displayTiming ? [`Timing: ${displayTiming}`] : []),
    ...(displayExtra ? [`Additional Notes: ${displayExtra}`] : []),
    ...(scope.plainNote ? [`Details: ${scope.plainNote}`] : []),
    ``,
    `PRICE BREAKDOWN:`,
    ...lineItems.map(
      (li) =>
        `- ${li.title}${li.subtitle ? ` (${li.subtitle})` : ""}: A$${li.unitExGst.toFixed(2)} ex. GST + A$${li.gst.toFixed(2)} GST = A$${li.totalInclGst.toFixed(2)}`
    ),
    `Subtotal (ex. GST): A$${subtotalExGst.toFixed(2)}`,
    `GST (10%): + A$${gstPortion.toFixed(2)}`,
    `Overall Total (incl. GST): ${formattedTotal}`,
    ``,
    `BOOKING DEPOSIT CLAUSE:`,
    `To confirm your booking, a booking deposit of A$100.00 + 10% GST (A$10.00) = A$110.00 AUD is required (deducted from your final balance).`,
    ``,
    `If you are okay with this quote, please click the link below to proceed — our team will be notified and our system will automatically send your secure 30-minute Square advance payment link & QR code right away:`,
    params.approvalUrl,
    ``,
    `Questions or want to adjust anything? Simply reply to this email or call 02 9070 3139.`,
    `Squeaky Kleaners • Greater Sydney, Australia`,
  ].join("\n");

  const bodyHtml = `
    ${sandboxMode ? SQUARE_SANDBOX_EMAIL_BANNER_HTML : ""}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for enquiring with <strong>Squeaky Kleaners</strong>! Please review your cleaning quote below (<strong>official Quote PDF attached</strong>):
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td style="padding:6px 0;color:#475569;">Quote Reference</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.leadId)}</td></tr>
      ${scope.websiteRef ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Website Ref</td><td style="padding:6px 0;font-family:monospace;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(scope.websiteRef)}</td></tr>` : ""}
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Service</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceType)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Address</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceAddress)}</td></tr>
      ${params.preferredDate ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Preferred Date</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.preferredDate)}</td></tr>` : ""}
      ${scope.items.length > 0 ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;vertical-align:top;">Items Included</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(scope.items.join(", "))}</td></tr>` : ""}
      ${displayTiming ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Timing</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(displayTiming)}</td></tr>` : ""}
      ${displayExtra ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Notes</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(displayExtra)}</td></tr>` : ""}
      ${scope.plainNote ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Details</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(scope.plainNote)}</td></tr>` : ""}
      ${
        lineItems.length > 1
          ? lineItems
              .map(
                (li) =>
                  `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">${li.qty !== "1" ? `${escapeHtml(li.qty)}&times; ` : ""}${escapeHtml(li.title)} (ex. GST)</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${li.unitExGst.toFixed(2)}</td></tr>`
              )
              .join("")
          : ""
      }
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Subtotal (ex. GST)</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${subtotalExGst.toFixed(2)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">GST (10%)</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">+ A$${gstPortion.toFixed(2)}</td></tr>
      <tr><td style="padding:8px 0 4px;color:#07222b;font-weight:700;border-top:1px solid #cde0e3;">Overall Total (incl. GST)</td><td style="padding:8px 0 4px;font-size:18px;font-weight:800;text-align:right;color:#0a6c7a;border-top:1px solid #cde0e3;">${escapeHtml(formattedTotal)}</td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
      <tr>
        <td style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:10px;padding:12px 14px;font-size:12.5px;line-height:1.55;color:#78350f;">
          <strong style="color:#92400e;">Booking Deposit Clause:</strong> To confirm your booking, a booking deposit of <strong>A$100.00 + 10% GST (A$10.00) = A$110.00 AUD</strong> is required (deducted from your final balance). Clicking the button below will automatically email you your secure 30-minute Square payment link &amp; QR code right away.
        </td>
      </tr>
    </table>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      <strong>If you are okay with this quote</strong>, please click the button below to proceed &mdash; you will immediately receive your <strong>A$110.00 ($100 + 10% GST)</strong> Square advance payment link &amp; QR code to lock in your booking.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.approvalUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Proceed Further &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <p style="margin:0 0 10px;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Or copy this link into your browser:<br/>
      <a href="${escapeHtml(params.approvalUrl)}" style="color:#0a6c7a;word-break:break-all;">${escapeHtml(params.approvalUrl)}</a>
    </p>
    <p style="margin:12px 0 0;padding-top:10px;border-top:1px solid #e2eef0;font-size:11.5px;line-height:1.5;color:#64748b;text-align:center;">
      Applicable Terms: <strong>${escapeHtml(serviceTerms.title)}</strong> (attached in your PDF &bull; <a href="${escapeHtml(serviceTerms.link)}" target="_blank" rel="noopener noreferrer" style="color:#0a6c7a;text-decoration:underline;">View Online</a>)
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Your Cleaning Quote",
      "Quote Approval Required",
      bodyHtml
    ),
  };
}

export function buildFinalJobInvoiceEmail(params: {
  customerName: string;
  invoiceNumber: string;
  jobId: string;
  serviceType: string;
  serviceAddress: string;
  notes?: string | null;
  jobTotal: number;
  customLineItems?: {
    description: string;
    subtitle?: string | null;
    qty?: number;
    rateExGst: number;
  }[];
  excludedItems?: string[];
  clientDisclaimer?: string | null;
  isQuote?: boolean;
  payments: {
    kind: string;
    method: string;
    amount: number;
    paidAt: string;
    reference?: string | null;
  }[];
}): { subject: string; text: string; html: string } {
  const greeting = params.customerName.trim() || "Valued Customer";
  const totalPaid = Number(
    params.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0).toFixed(2)
  );
  const cleanCustomItems = (params.customLineItems ?? [])
    .map((item) => {
      const qty = Number(item.qty) > 0 ? Number(item.qty) : 1;
      const rateExGst = Number(item.rateExGst) || 0;
      return {
        description: String(item.description || "").trim(),
        subtitle: item.subtitle ? String(item.subtitle).trim() : "",
        qty,
        rateExGst,
        amountExGst: Number((qty * rateExGst).toFixed(2)),
      };
    })
    .filter((item) => item.description.length > 0);
  const cleanExcluded = (params.excludedItems ?? [])
    .map((x) => x.trim())
    .filter(Boolean);
  const cleanDisclaimer = (params.clientDisclaimer ?? "").trim();

  const subtotalExGst =
    cleanCustomItems.length > 0
      ? Number(
          cleanCustomItems
            .reduce((sum, item) => sum + item.amountExGst, 0)
            .toFixed(2)
        )
      : Number(
          (
            (params.jobTotal > 0 ? params.jobTotal : totalPaid) / 1.1
          ).toFixed(2)
        );
  const overallTotal =
    cleanCustomItems.length > 0
      ? Number((subtotalExGst * 1.1).toFixed(2))
      : Number((params.jobTotal > 0 ? params.jobTotal : totalPaid).toFixed(2));
  const gstPortion = Number((overallTotal - subtotalExGst).toFixed(2));
  const balanceDue = Math.max(0, Number((overallTotal - totalPaid).toFixed(2)));

  const sandboxMode = isSquareSandboxMode();
  const scope = parseQuoteScopeDetails(params.notes);
  const baseSubject = `Final Tax Invoice & Payment Summary (${params.jobId}) — A$${overallTotal.toFixed(2)} AUD | Squeaky Kleaners`;
  const subject = sandboxMode ? `[SANDBOX TEST] ${baseSubject}` : baseSubject;

  const formatPaymentLabel = (p: { kind: string; method: string }) => {
    const k =
      p.kind === "DEPOSIT"
        ? "Booking Deposit"
        : p.kind === "BALANCE"
          ? "Final Balance Payment"
          : p.kind === "ADJUSTMENT"
            ? "Payment Adjustment"
            : "Service Payment";
    const m =
      p.method === "CASH_TO_CLEANER" || p.method === "HAND_CASH"
        ? "Hand Cash (to Cleaner)"
        : p.method === "CASH_TO_COMPANY"
          ? "Cash (to Company)"
          : p.method === "BANK_TRANSFER"
            ? "Bank Transfer (Verified)"
            : "Square Online / QR";
    return `${k} (${m})`;
  };

  const text = [
    ...(sandboxMode ? [SQUARE_SANDBOX_TEXT_NOTICE, ``] : []),
    `Hi ${greeting},`,
    ``,
    `Thank you for choosing Squeaky Kleaners! Your cleaning service (${params.jobId}) is now complete. Please find your official Final Tax Invoice PDF attached with the complete breakdown of your services, advance deposit, and final balance payments:`,
    ``,
    `Invoice #: ${params.invoiceNumber}`,
    `Job Reference: ${params.jobId}`,
    ...(scope.websiteRef ? [`Website Ref: ${scope.websiteRef}`] : []),
    `Service: ${params.serviceType}`,
    `Property Address: ${params.serviceAddress}`,
    ...(cleanCustomItems.length === 0 && scope.items.length > 0
      ? [`Items Included: ${scope.items.join(", ")}`]
      : []),
    ...(scope.timing ? [`Timing: ${scope.timing}`] : []),
    ``,
    ...(cleanCustomItems.length > 0
      ? [
          `COMPLETED SERVICES & ADJUSTMENTS (Excl. GST):`,
          ...cleanCustomItems.map(
            (item) =>
              `- ${item.description}${item.subtitle ? ` (${item.subtitle})` : ""}: A$${item.amountExGst.toFixed(2)}`
          ),
          ``,
        ]
      : []),
    `OVERALL PRICING (AUD):`,
    `Subtotal (ex. GST): A$${subtotalExGst.toFixed(2)}`,
    `GST (10%): + A$${gstPortion.toFixed(2)}`,
    `Overall Job Total (incl. GST): A$${overallTotal.toFixed(2)} AUD`,
    ...(cleanExcluded.length > 0
      ? [``, `EXCLUDED / NOT DONE:`, ...cleanExcluded.map((ex) => `- ${ex}`)]
      : []),
    ...(cleanDisclaimer ? [``, cleanDisclaimer] : []),
    ``,
    `PAYMENT BREAKDOWN (ADVANCE & BALANCE):`,
    ...(params.payments.length > 0
      ? params.payments.map(
          (p) =>
            `- ${formatPaymentLabel(p)}: A$${Number(p.amount).toFixed(2)}${p.reference ? ` (Ref: ${p.reference})` : ""}`
        )
      : [`- No payments recorded yet.`]),
    `Total Paid: A$${totalPaid.toFixed(2)} AUD`,
    `Remaining Balance Due: A$${balanceDue.toFixed(2)} AUD`,
    ``,
    `Please retain the attached ATO-compliant Final Tax Invoice PDF for your records.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Pty Ltd (ABN 69 671 705 552)`,
    `02 9070 3139 • sales@squeakykleaners.com.au`,
  ].join("\n");

  const customLineItemsHtml =
    cleanCustomItems.length > 0
      ? cleanCustomItems
          .map(
            (item) => `
      <tr>
        <td style="padding:6px 0;color:#0f172a;border-top:1px solid #e2eef0;">
          <strong>${escapeHtml(item.description)}</strong>${item.subtitle ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(item.subtitle)}</div>` : ""}
        </td>
        <td style="padding:6px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;vertical-align:top;">
          A$${item.amountExGst.toFixed(2)}
        </td>
      </tr>`
          )
          .join("")
      : "";

  const excludedBlockHtml =
    cleanExcluded.length > 0 || cleanDisclaimer
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:12px 16px;margin-bottom:14px;font-size:12.5px;color:#334155;">
      ${
        cleanExcluded.length > 0
          ? `<tr><td style="padding:0 0 6px;font-weight:800;color:#92400e;">Excluded;</td></tr>
      <tr><td style="padding:0 0 ${cleanDisclaimer ? "10px" : "0"};line-height:1.55;color:#475569;">${cleanExcluded.map((ex) => `&bull; ${escapeHtml(ex)}`).join("<br/>")}</td></tr>`
          : ""
      }
      ${
        cleanDisclaimer
          ? `<tr><td style="padding:0;line-height:1.55;color:#475569;white-space:pre-line;">${escapeHtml(cleanDisclaimer)}</td></tr>`
          : ""
      }
    </table>`
      : "";

  const paymentRowsHtml =
    params.payments.length > 0
      ? params.payments
          .map(
            (p) =>
              `<tr>
                <td style="padding:6px 0;color:#334155;border-top:1px solid #dcfce7;">
                  ${escapeHtml(formatPaymentLabel(p))}${p.reference ? `<div style="font-size:11px;color:#64748b;font-family:monospace;">Ref: ${escapeHtml(p.reference)}</div>` : ""}
                </td>
                <td style="padding:6px 0;font-weight:700;text-align:right;color:#15803d;border-top:1px solid #dcfce7;vertical-align:top;">
                  A$${Number(p.amount).toFixed(2)}
                </td>
              </tr>`
          )
          .join("")
      : `<tr><td colspan="2" style="padding:6px 0;color:#64748b;">No payments recorded yet.</td></tr>`;

  const bodyHtml = `
    ${sandboxMode ? SQUARE_SANDBOX_EMAIL_BANNER_HTML : ""}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        params.isQuote
          ? `Thank you for choosing <strong>Squeaky Kleaners</strong>. Please find your updated cleaning quotation summary for <strong>${escapeHtml(params.jobId)}</strong> below, with your <strong>Updated Quote PDF attached</strong>:`
          : `Thank you for choosing <strong>Squeaky Kleaners</strong>! Your service (<strong>${escapeHtml(params.jobId)}</strong>) is complete. Below is your complete payment summary (including booking deposit and final balance), with your <strong>official Final Tax Invoice PDF attached</strong>:`
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:14px;font-size:13px;">
      ${
        params.isQuote
          ? `<tr><td style="padding:5px 0;color:#475569;">Quote Reference</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.jobId)}</td></tr>`
          : `<tr><td style="padding:5px 0;color:#475569;">Invoice #</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.invoiceNumber)}</td></tr>`
      }
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Service</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceType)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Address</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceAddress)}</td></tr>
      ${cleanCustomItems.length === 0 && scope.items.length > 0 ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;vertical-align:top;">Items Included</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(scope.items.join(", "))}</td></tr>` : ""}
      ${customLineItemsHtml}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Subtotal (ex. GST)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${subtotalExGst.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">GST (10%)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">+ A$${gstPortion.toFixed(2)}</td></tr>
      <tr><td style="padding:7px 0 3px;color:#07222b;font-weight:700;border-top:1px solid #cde0e3;">Overall Job Total (incl. GST)</td><td style="padding:7px 0 3px;font-size:16px;font-weight:800;text-align:right;color:#0a6c7a;border-top:1px solid #cde0e3;">A$${overallTotal.toFixed(2)} AUD</td></tr>
    </table>
    ${excludedBlockHtml}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td colspan="2" style="padding:0 0 6px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#166534;">Payment Breakdown (Booking Deposit &amp; Balance)</td></tr>
      ${paymentRowsHtml}
      <tr><td style="padding:8px 0 4px;color:#166534;font-weight:800;border-top:1px solid #bbf7d0;">Total Paid (incl. GST)</td><td style="padding:8px 0 4px;font-size:16px;font-weight:800;text-align:right;color:#15803d;border-top:1px solid #bbf7d0;">A$${totalPaid.toFixed(2)} AUD</td></tr>
      <tr><td style="padding:4px 0 0;color:#475569;font-weight:600;">Remaining Balance Due</td><td style="padding:4px 0 0;font-weight:700;text-align:right;color:#0f172a;">A$${balanceDue.toFixed(2)} AUD</td></tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Please keep the attached ATO-compliant Final Tax Invoice PDF for your tax &amp; bond records.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Final Tax Invoice & Payment Summary",
      `Job ${params.jobId} • Paid Summary`,
      bodyHtml
    ),
  };
}

export function getBankTransferDetails(): {
  accountName: string;
  bsb: string;
  accountNumber: string;
} {
  return {
    accountName:
      (process.env.BANK_ACCOUNT_NAME || "").trim() ||
      "SQUEAKY KLEANERS PTY LTD",
    bsb: (process.env.BANK_BSB || "").trim() || "067873",
    accountNumber:
      (process.env.BANK_ACCOUNT_NUMBER || "").trim() || "13323646",
  };
}

export function buildBankTransferInvoiceEmail(params: {
  customerName: string;
  invoiceNumber: string;
  jobId: string;
  serviceType: string;
  serviceAddress: string;
  jobTotal: number;
  amountDue: number;
  payments: {
    kind: string;
    method: string;
    amount: number;
    reference?: string | null;
  }[];
}): { subject: string; text: string; html: string } {
  const greeting = params.customerName.trim() || "Valued Customer";
  const bank = getBankTransferDetails();
  const overallTotal = Number(Math.max(0, params.jobTotal).toFixed(2));
  const amountDue = Number(Math.max(0, params.amountDue).toFixed(2));
  const totalPaid = Number(
    params.payments
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      .toFixed(2)
  );
  const subtotalExGst = Number((overallTotal / 1.1).toFixed(2));
  const gstPortion = Number((overallTotal - subtotalExGst).toFixed(2));

  const subject = `Final Tax Invoice & Bank Transfer Details (${params.jobId}) — A$${amountDue.toFixed(2)} Due | Squeaky Kleaners`;

  const text = [
    `Hi ${greeting},`,
    ``,
    `Thank you for choosing Squeaky Kleaners! Please find your official Tax Invoice PDF attached for job ${params.jobId}.`,
    ``,
    `Invoice #: ${params.invoiceNumber}`,
    `Job Reference: ${params.jobId}`,
    `Service: ${params.serviceType}`,
    `Property Address: ${params.serviceAddress}`,
    ``,
    `PRICING & BALANCE SUMMARY (AUD):`,
    `Subtotal (ex. GST): A$${subtotalExGst.toFixed(2)}`,
    `GST (10%): + A$${gstPortion.toFixed(2)}`,
    `Overall Job Total (incl. GST): A$${overallTotal.toFixed(2)} AUD`,
    `Paid So Far: A$${totalPaid.toFixed(2)} AUD`,
    `Final Balance Due: A$${amountDue.toFixed(2)} AUD`,
    ``,
    `BANK TRANSFER DETAILS:`,
    `Kindly make the payment to the following bank account:`,
    `Account Name: ${bank.accountName}`,
    `BSB: ${bank.bsb}`,
    ...(bank.accountNumber ? [`Account Number: ${bank.accountNumber}`] : []),
    `Payment Reference: ${params.jobId}`,
    ``,
    `Once transferred, please reply to this email with your payment receipt or screenshot so our team can mark your invoice as Paid right away.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Pty Ltd (ABN 69 671 705 552)`,
    `02 9070 3139 • sales@squeakykleaners.com.au`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for choosing <strong>Squeaky Kleaners</strong>! Please find your official <strong>Tax Invoice PDF attached</strong> for job <strong>${escapeHtml(params.jobId)}</strong> along with our bank transfer details below:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:14px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#475569;">Invoice #</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.invoiceNumber)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Service</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceType)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Address</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceAddress)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Subtotal (ex. GST)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${subtotalExGst.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">GST (10%)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">+ A$${gstPortion.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Overall Job Total (incl. GST)</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${overallTotal.toFixed(2)} AUD</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Paid So Far</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#15803d;border-top:1px solid #e2eef0;">A$${totalPaid.toFixed(2)} AUD</td></tr>
      <tr><td style="padding:8px 0 2px;color:#07222b;font-weight:800;border-top:1px solid #cde0e3;">Final Balance Due</td><td style="padding:8px 0 2px;font-size:16px;font-weight:800;text-align:right;color:#0a6c7a;border-top:1px solid #cde0e3;">A$${amountDue.toFixed(2)} AUD</td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td colspan="2" style="padding:0 0 8px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#92400e;">Bank Transfer Details</td></tr>
      <tr><td style="padding:4px 0;color:#78350f;">Account Name</td><td style="padding:4px 0;font-weight:700;text-align:right;color:#0f172a;">${escapeHtml(bank.accountName)}</td></tr>
      <tr><td style="padding:4px 0;color:#78350f;border-top:1px solid #fef3c7;">BSB</td><td style="padding:4px 0;font-family:monospace;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #fef3c7;">${escapeHtml(bank.bsb)}</td></tr>
      ${
        bank.accountNumber
          ? `<tr><td style="padding:4px 0;color:#78350f;border-top:1px solid #fef3c7;">Account Number</td><td style="padding:4px 0;font-family:monospace;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #fef3c7;">${escapeHtml(bank.accountNumber)}</td></tr>`
          : ""
      }
      <tr><td style="padding:4px 0;color:#78350f;border-top:1px solid #fef3c7;">Payment Reference</td><td style="padding:4px 0;font-family:monospace;font-weight:700;text-align:right;color:#0a6c7a;border-top:1px solid #fef3c7;">${escapeHtml(params.jobId)}</td></tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Please reply to this email with your bank transfer receipt once paid so our team can confirm your payment and update your invoice to <strong>Paid</strong>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Final Tax Invoice — Bank Transfer",
      `Job ${params.jobId} • Bank Payment Details`,
      bodyHtml
    ),
  };
}

export function buildStaffBroadcastEmail(params: {
  recipientName: string;
  subject: string;
  message: string;
  senderName: string;
  senderRoleLabel: string;
  audienceLabel: string;
}) {
  const greeting = params.recipientName.trim() || "Team Member";
  const cleanSubject = params.subject.trim();
  const cleanMessage = params.message.trim();

  const text = [
    `Hi ${greeting},`,
    ``,
    cleanMessage,
    ``,
    `---`,
    `From: Administrative — Squeaky Kleaners Pty Ltd`,
    `Sent by: ${params.senderName} (${params.senderRoleLabel})`,
    `Audience: ${params.audienceLabel}`,
    `Squeaky Kleaners Pty Ltd • Greater Sydney, NSW, Australia`,
    `Phone: 02 9070 3139 • Web: https://squeakykleaners.com.au • Email: sales@squeakykleaners.com.au`,
    `This is an automated no-reply staff announcement from Squeaky Kleaners CRM.`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <div style="margin:0 0 20px;padding:16px 18px;background:#f8fbfb;border:1px solid #d9e7e9;border-left:4px solid #0a6c7a;border-radius:10px;font-size:14px;line-height:1.65;color:#0f172a;white-space:pre-line;">${escapeHtml(cleanMessage)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3f8f8;border:1px solid #e2eef0;border-radius:10px;font-size:12px;color:#475569;">
      <tr>
        <td style="padding:9px 14px;color:#64748b;">Sent By</td>
        <td style="padding:9px 14px;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.senderName)} (${escapeHtml(params.senderRoleLabel)})</td>
      </tr>
      <tr>
        <td style="padding:9px 14px;color:#64748b;border-top:1px solid #e2eef0;">Audience</td>
        <td style="padding:9px 14px;font-weight:600;text-align:right;color:#0a6c7a;border-top:1px solid #e2eef0;">${escapeHtml(params.audienceLabel)}</td>
      </tr>
    </table>
  `;

  return {
    subject: cleanSubject,
    text,
    html: wrapBrandedHtml(cleanSubject, "Staff Announcement", bodyHtml, {
      isNoReply: true,
      fromAdministrative: true,
    }),
  };
}

export function buildLeadInquiryThankYouEmail(params: {
  customerName: string;
  leadId?: string;
  serviceType?: string;
  serviceAddress?: string;
  serviceArea?: string;
  preferredDate?: string | null;
}) {
  const greeting = params.customerName.trim() || "Valued Customer";
  const serviceName = (params.serviceType || "").trim();
  const subject = serviceName
    ? `Thank You for Your ${serviceName} Enquiry — Squeaky Kleaners`
    : `Thank You for Your Enquiry — Squeaky Kleaners`;

  const text = [
    `Hi ${greeting},`,
    ``,
    serviceName
      ? `Thank you for enquiring with Squeaky Kleaners regarding ${serviceName}! We have received your enquiry and our sales team will contact you shortly to discuss your requirements and prepare your tailored quote.`
      : `Thank you for enquiring with Squeaky Kleaners! We have received your enquiry and our sales team will contact you shortly to discuss your requirements and assist you further.`,
    ...(serviceName ? [``, `Service Applied For: ${serviceName}`] : []),
    ``,
    `Need to speak with us as soon as possible?`,
    `Sales Email: sales@squeakykleaners.com.au`,
    `Phone: 02 9070 3139`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `Greater Sydney, NSW, Australia | squeakykleaners.com.au`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for reaching out to <strong>Squeaky Kleaners</strong>${serviceName ? ` regarding <strong>${escapeHtml(serviceName)}</strong>` : ""}! We have received your enquiry and our <strong>Sales Team</strong> will contact you very soon to assist you and prepare your tailored quote.
    </p>
    ${
      serviceName
        ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:4px 0;color:#475569;">Service Applied For</td><td style="padding:4px 0;font-weight:700;text-align:right;color:#0a6c7a;">${escapeHtml(serviceName)}</td></tr>
    </table>`
        : ""
    }
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
      <tr>
        <td style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f5b841;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.6;color:#78350f;">
          <div style="font-weight:700;color:#92400e;margin-bottom:6px;">Need to reach us as soon as possible?</div>
          <div>
            <strong>Call Us:</strong>
            <a href="tel:0290703139" style="color:#0a6c7a;font-weight:700;text-decoration:none;">02 9070 3139</a>
          </div>
          <div>
            <strong>Email Sales:</strong>
            <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;font-weight:700;text-decoration:none;">sales@squeakykleaners.com.au</a>
          </div>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      We look forward to helping make your property spotless!
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Thank You for Your Enquiry",
      "Enquiry Received",
      bodyHtml
    ),
  };
}

export function buildLeadFollowUpEmail(params: {
  customerName: string;
  serviceType?: string | null;
}) {
  const greeting = params.customerName.trim() || "Valued Customer";
  const serviceName = (params.serviceType || "").trim() || "Cleaning Service";
  const subject = `Following Up on Your ${serviceName} Enquiry — Squeaky Kleaners`;

  const text = [
    `Hi ${greeting},`,
    ``,
    `We hope you're doing well! We're just checking in regarding your recent ${serviceName} enquiry with Squeaky Kleaners.`,
    ``,
    `If you have any questions about our ${serviceName} service, would like to review or adjust your quote, or are ready to lock in a preferred date, our sales team would be delighted to help.`,
    ``,
    `You can reach our sales team anytime:`,
    `Sales Email: sales@squeakykleaners.com.au`,
    `Phone: 02 9070 3139`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `Greater Sydney, NSW, Australia | squeakykleaners.com.au`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      We hope you&apos;re having a great week! We are writing to politely follow up on your recent <strong>${escapeHtml(serviceName)}</strong> enquiry with <strong>Squeaky Kleaners</strong>.
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      If you have any questions about our <strong>${escapeHtml(serviceName)}</strong> service, would like to discuss your requirements further, or are ready to book your preferred date, our <strong>Sales Team</strong> is ready to help get everything arranged smoothly for you.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
      <tr>
        <td style="background:#f3f8f8;border:1px solid #cde0e3;border-left:4px solid #0a6c7a;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.65;color:#1e293b;">
          <div style="font-weight:700;color:#07222b;margin-bottom:6px;">Contact Our Sales Team Directly</div>
          <div>
            <strong>Call Us:</strong>
            <a href="tel:0290703139" style="color:#0a6c7a;font-weight:700;text-decoration:none;">02 9070 3139</a>
          </div>
          <div>
            <strong>Email Sales:</strong>
            <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;font-weight:700;text-decoration:none;">sales@squeakykleaners.com.au</a>
          </div>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Thank you for considering Squeaky Kleaners &mdash; we look forward to hearing from you soon!
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Following Up on Your Enquiry",
      "Friendly Follow-Up",
      bodyHtml
    ),
  };
}

export function buildStaffTaskAssignedEmail(params: {
  recipientName: string;
  taskType: string;
  taskTitle: string;
  taskRef: string;
  summary: string;
  scheduleOrDue?: string | null;
  assignedBy: string;
  directUrl: string;
  ctaLabel?: string;
}) {
  const greeting = params.recipientName.trim() || "Team Member";
  const cta = params.ctaLabel || "Open Task in CRM";
  const subject = `${params.taskType}: ${params.taskTitle} | Squeaky Kleaners CRM`;

  const text = [
    `Hi ${greeting},`,
    ``,
    `A new task has been assigned to you in Squeaky Kleaners CRM:`,
    ``,
    `Task Type: ${params.taskType}`,
    `Reference: ${params.taskRef}`,
    `Title: ${params.taskTitle}`,
    ...(params.scheduleOrDue ? [`Schedule / Due: ${params.scheduleOrDue}`] : []),
    `Assigned By: ${params.assignedBy}`,
    `Details: ${params.summary}`,
    ``,
    `Open directly: ${params.directUrl}`,
    ``,
    `---`,
    `From: Administrative — Squeaky Kleaners Pty Ltd`,
    `This is an automated no-reply notification from Squeaky Kleaners CRM.`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      A new task has been created and assigned to you in <strong>Squeaky Kleaners CRM</strong>:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:6px 0;color:#475569;">Task Type</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#0a6c7a;">${escapeHtml(params.taskType)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Reference</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;border-top:1px solid #e2eef0;">${escapeHtml(params.taskRef)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Task</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.taskTitle)}</td></tr>
      ${params.scheduleOrDue ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Schedule / Due</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.scheduleOrDue)}</td></tr>` : ""}
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Assigned By</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.assignedBy)}</td></tr>
    </table>
    <div style="margin:0 0 20px;padding:12px 14px;background:#f8fbfb;border:1px solid #d9e7e9;border-left:4px solid #0a6c7a;border-radius:10px;font-size:13px;line-height:1.6;color:#1e293b;">
      ${escapeHtml(params.summary)}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.directUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(cta)} &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Direct link:<br/>
      <a href="${escapeHtml(params.directUrl)}" style="color:#0a6c7a;word-break:break-all;">${escapeHtml(params.directUrl)}</a>
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(params.taskType, "Task Assigned to You", bodyHtml, {
      isNoReply: true,
      fromAdministrative: true,
    }),
  };
}

export function buildInternalReviewRequestEmail(params: {
  customerName: string;
  jobId: string;
  serviceType: string;
  serviceAddress?: string | null;
  internalReviewUrl: string;
}): { subject: string; text: string; html: string } {
  const greeting = params.customerName.trim() || "Valued Customer";
  const serviceName = (params.serviceType || "").trim() || "Cleaning Service";

  const subject = `How Was Your ${serviceName}? Share Quick Feedback — Squeaky Kleaners`;

  const text = [
    `Hi ${greeting},`,
    ``,
    `Thank you for choosing Squeaky Kleaners for your ${serviceName} (${params.jobId})!`,
    params.serviceAddress ? `Property: ${params.serviceAddress}` : null,
    ``,
    `We hope everything is sparkling clean! Could you spare 30 seconds to share your quick feedback directly with our Sydney team?`,
    ``,
    `Share Your Feedback: ${params.internalReviewUrl}`,
    ``,
    `If anything wasn't 100% to your satisfaction, let us know on the form or call 02 9070 3139 right away so we can make it right.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `Greater Sydney, NSW, Australia | squeakykleaners.com.au`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for choosing <strong>Squeaky Kleaners</strong> for your <strong>${escapeHtml(serviceName)}</strong> (Job <strong>${escapeHtml(params.jobId)}</strong>)!
    </p>
    ${params.serviceAddress ? `<p style="margin:0 0 16px;font-size:13px;color:#475569;">Property: <strong>${escapeHtml(params.serviceAddress)}</strong></p>` : ""}
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
      We'd love to hear how our team did! Please take 30 seconds to rate your clean using our quick feedback form below:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:18px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.internalReviewUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Rate Your Clean &rarr;</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;text-align:center;">
      Or open this link: <a href="${escapeHtml(params.internalReviewUrl)}" style="color:#0a6c7a;word-break:break-all;">${escapeHtml(params.internalReviewUrl)}</a>
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "How Was Your Clean?",
      "Squeaky Kleaners Feedback",
      bodyHtml
    ),
  };
}

export function buildJobReviewRequestEmail(params: {
  customerName: string;
  jobId: string;
  serviceType: string;
  serviceAddress?: string | null;
  reviewUrl?: string | null;
}): { subject: string; text: string; html: string } {
  const greeting = params.customerName.trim() || "Valued Customer";
  const serviceName = (params.serviceType || "").trim() || "Cleaning Service";
  const reviewUrl =
    (params.reviewUrl || "").trim() ||
    (process.env.GOOGLE_REVIEW_URL || "").trim() ||
    "https://www.google.com/search?q=Squeaky+Kleaners+Sydney+reviews#lrd=0x237be1c91b098c6d:0x133779431bba3247,3,,,,";

  const subject = `How Was Your ${serviceName}? Leave a Quick Review — Squeaky Kleaners`;

  const text = [
    `Hi ${greeting},`,
    ``,
    `Thank you for choosing Squeaky Kleaners for your ${serviceName} (${params.jobId})!`,
    params.serviceAddress ? `Property: ${params.serviceAddress}` : null,
    ``,
    `We hope your property is sparkling clean and you're delighted with the result. If you have 30 seconds, we would truly appreciate a quick Google review — your feedback helps our local Sydney team grow and serve more customers like you.`,
    ``,
    `Leave a Review Here: ${reviewUrl}`,
    ``,
    `If anything wasn't 100% to your satisfaction, please reply directly to this email or call 02 9070 3139 right away so we can make it right.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `Greater Sydney, NSW, Australia | squeakykleaners.com.au`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you for choosing <strong>Squeaky Kleaners</strong> for your recent <strong>${escapeHtml(serviceName)}</strong>! We hope everything looks spotless and exceeded your expectations.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:4px 0;color:#475569;">Booking Reference</td><td style="padding:4px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.jobId)}</td></tr>
      <tr><td style="padding:4px 0;color:#475569;border-top:1px solid #e2eef0;">Service Completed</td><td style="padding:4px 0;font-weight:700;text-align:right;color:#0a6c7a;border-top:1px solid #e2eef0;">${escapeHtml(serviceName)}</td></tr>
      ${params.serviceAddress ? `<tr><td style="padding:4px 0;color:#475569;border-top:1px solid #e2eef0;">Property</td><td style="padding:4px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceAddress)}</td></tr>` : ""}
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:16px;">
      <tr>
        <td align="center" style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:18px 16px;">
          <div style="font-size:20px;letter-spacing:4px;color:#f59e0b;margin-bottom:6px;">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
          <div style="font-size:14px;font-weight:700;color:#07222b;margin-bottom:6px;">Loved your clean? Share your experience!</div>
          <div style="font-size:12.5px;color:#78350f;margin-bottom:14px;line-height:1.5;">
            It takes less than 30 seconds and means the world to our local Sydney cleaning team.
          </div>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
                <a href="${escapeHtml(reviewUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
                  Leave a Google Review &rarr;
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 10px;font-size:12.5px;line-height:1.6;color:#475569;">
      If anything wasn&rsquo;t 100% to your satisfaction, please reply directly to this email or call
      <a href="tel:0290703139" style="color:#0a6c7a;font-weight:700;text-decoration:none;">02 9070 3139</a>
      and we&rsquo;ll make it right immediately.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Thank You for Choosing Us!",
      "Job Completed • Review Request",
      bodyHtml
    ),
  };
}

/**
 * Branded 1-month advance renewal reminder sent FIRST to Admin (Owner)
 * with a one-click "Noticed" button. If not clicked within 5 days, an escalation
 * email is automatically sent to the Developer.
 */
export function buildSubscriptionAdminReminderEmail(params: {
  subscriptionId: string;
  name: string;
  provider?: string | null;
  category: string;
  billingCycle: string;
  costAmount: number;
  endDate: string;
  daysLeft: number;
  autoRenew: boolean;
  notes?: string | null;
  noticeUrl: string;
  recordsUrl: string;
}): { subject: string; text: string; html: string } {
  const daysText =
    params.daysLeft < 0
      ? `Expired ${Math.abs(params.daysLeft)} day(s) ago`
      : params.daysLeft === 0
        ? "Ends today"
        : `${params.daysLeft} day(s) remaining`;

  const costText =
    params.costAmount > 0 ? `A$${params.costAmount.toFixed(2)} AUD` : "Not set";

  const subject = `Subscription Renewal Alert: ${params.name} ends ${params.endDate} (${daysText}) — Squeaky CRM`;

  const text = [
    `Hi Admin,`,
    ``,
    `Your subscription "${params.name}"${params.provider ? ` (${params.provider})` : ""} is approaching its end/renewal date within 1 month.`,
    ``,
    `Record ID: ${params.subscriptionId}`,
    `Subscription: ${params.name}`,
    ...(params.provider ? [`Provider: ${params.provider}`] : []),
    `Category: ${params.category}`,
    `Billing Cycle: ${params.billingCycle}`,
    `Cost: ${costText}`,
    `End / Renewal Date: ${params.endDate} (${daysText})`,
    `Auto-Renew: ${params.autoRenew ? "Enabled" : "Disabled / Manual"}`,
    ...(params.notes ? [`Notes: ${params.notes}`] : []),
    ``,
    `ACTION REQUIRED — Click "Noticed" within 5 days:`,
    params.noticeUrl,
    ``,
    `If you do not click "Noticed" within 5 days, the CRM will automatically escalate and email the Developer team.`,
    ``,
    `View in CRM: ${params.recordsUrl}`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>Admin</strong>,
    </p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
      The following subscription in <strong>Operations &rarr; Records</strong> is due to end within 1 month. Please review and click <strong>Noticed</strong> below to acknowledge:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#475569;">Record ID</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.subscriptionId)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Subscription</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.name)}</td></tr>
      ${params.provider ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Provider</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.provider)}</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Category / Cycle</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.category)} &bull; ${escapeHtml(params.billingCycle)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Cost</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(costText)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">End / Renewal Date</td><td style="padding:5px 0;font-weight:800;text-align:right;color:#b91c1c;border-top:1px solid #e2eef0;">${escapeHtml(params.endDate)} (${escapeHtml(daysText)})</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Auto-Renew</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${params.autoRenew ? "Enabled" : "Manual Renewal"}</td></tr>
      ${params.notes ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Notes</td><td style="padding:5px 0;font-weight:500;text-align:right;color:#334155;border-top:1px solid #e2eef0;">${escapeHtml(params.notes)}</td></tr>` : ""}
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:16px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#059669" style="border-radius:10px;background-color:#059669;">
            <a href="${escapeHtml(params.noticeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:10px;">&#10003; Noticed</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr>
        <td style="background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:10px;padding:11px 14px;font-size:12.5px;line-height:1.5;color:#78350f;">
          <strong>5-Day Escalation Rule:</strong> If <strong>Noticed</strong> is not clicked within <strong>5 days</strong>, an escalation alert will automatically be emailed to the Developer team.
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:12px;color:#64748b;text-align:center;">
      <a href="${escapeHtml(params.recordsUrl)}" style="color:#0a6c7a;font-weight:700;text-decoration:none;">Open Operations &rarr; Records in CRM</a>
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Subscription Ending Soon",
      "1-Month Renewal Reminder • Admin Notice",
      bodyHtml
    ),
  };
}

/**
 * Escalation email sent to Developers if Admin has NOT clicked "Noticed"
 * within 5 days of receiving the 1-month subscription expiry reminder.
 */
export function buildSubscriptionDeveloperEscalationEmail(params: {
  subscriptionId: string;
  name: string;
  provider?: string | null;
  category: string;
  billingCycle: string;
  costAmount: number;
  endDate: string;
  daysLeft: number;
  adminRemindedAt: string;
  noticeUrl: string;
  recordsUrl: string;
}): { subject: string; text: string; html: string } {
  const daysText =
    params.daysLeft < 0
      ? `Expired ${Math.abs(params.daysLeft)} day(s) ago`
      : params.daysLeft === 0
        ? "Ends today"
        : `${params.daysLeft} day(s) remaining`;

  const costText =
    params.costAmount > 0 ? `A$${params.costAmount.toFixed(2)} AUD` : "Not set";

  const subject = `[ESCALATION] Subscription Renewal Unnoticed (5+ Days): ${params.name} ends ${params.endDate}`;

  const text = [
    `Hi Developer Team,`,
    ``,
    `ESCALATION ALERT: Admin was emailed 5+ days ago (${params.adminRemindedAt}) about the subscription "${params.name}" expiring on ${params.endDate} (${daysText}), and has NOT clicked "Noticed" yet.`,
    ``,
    `Record ID: ${params.subscriptionId}`,
    `Subscription: ${params.name}`,
    ...(params.provider ? [`Provider: ${params.provider}`] : []),
    `Category: ${params.category} (${params.billingCycle})`,
    `Cost: ${costText}`,
    `End / Renewal Date: ${params.endDate} (${daysText})`,
    ``,
    `Mark as Noticed: ${params.noticeUrl}`,
    `Manage in CRM: ${params.recordsUrl}`,
  ].join("\n");

  const bodyHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
      <tr>
        <td style="background:#fef2f2;border:1.5px solid #fca5a5;border-left:5px solid #dc2626;border-radius:10px;padding:12px 14px;font-size:13px;line-height:1.55;color:#7f1d1d;">
          <strong style="color:#991b1b;">5-Day Unnoticed Escalation:</strong> Admin was emailed on <strong>${escapeHtml(params.adminRemindedAt.slice(0, 10))}</strong> about this expiring subscription and has <strong>not clicked Noticed</strong> within 5 days.
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#475569;">Record ID</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.subscriptionId)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2e8f0;">Subscription</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2e8f0;">${escapeHtml(params.name)}</td></tr>
      ${params.provider ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2e8f0;">Provider</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2e8f0;">${escapeHtml(params.provider)}</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2e8f0;">Category / Cycle</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2e8f0;">${escapeHtml(params.category)} &bull; ${escapeHtml(params.billingCycle)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2e8f0;">Cost</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0f172a;border-top:1px solid #e2e8f0;">${escapeHtml(costText)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2e8f0;">End / Renewal Date</td><td style="padding:5px 0;font-weight:800;text-align:right;color:#dc2626;border-top:1px solid #e2e8f0;">${escapeHtml(params.endDate)} (${escapeHtml(daysText)})</td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;">
      <tr><td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
          <td align="center" bgcolor="#0a6c7a" style="border-radius:10px;background-color:#0a6c7a;">
            <a href="${escapeHtml(params.recordsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Open Operations &rarr; Records</a>
          </td>
          <td width="10"></td>
          <td align="center" bgcolor="#059669" style="border-radius:10px;background-color:#059669;">
            <a href="${escapeHtml(params.noticeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 22px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">&#10003; Mark Noticed</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Developer Escalation Alert",
      "Subscription Renewal Unnoticed (5+ Days)",
      bodyHtml
    ),
  };
}

/**
 * Customer Refund Confirmation Email — sent automatically whenever a payment refund
 * is processed (either directly by Admin/Developer or upon approval of a refund request).
 */
export function buildRefundProcessedEmail(params: {
  customerName: string;
  refundPaymentId: string;
  originalPaymentId: string;
  originalPaymentKind: string;
  paymentMethod: string;
  refundAmount: number;
  reason: string;
  serviceType?: string | null;
  jobId?: string | null;
  leadId?: string | null;
  providerRefundId?: string | null;
}): { subject: string; text: string; html: string } {
  const greeting = params.customerName.trim() || "Valued Customer";
  const amount = Number(Math.abs(params.refundAmount || 0).toFixed(2));
  const exGst = Number((amount / 1.1).toFixed(2));
  const gst = Number((amount - exGst).toFixed(2));
  const amountText = `A$${amount.toFixed(2)} AUD`;
  const refCode = params.jobId || params.leadId || params.originalPaymentId;
  const kindLabel =
    params.originalPaymentKind === "DEPOSIT"
      ? "Booking Deposit"
      : params.originalPaymentKind === "BALANCE"
        ? "Balance Payment"
        : "Payment";
  const methodLabel =
    params.paymentMethod === "ONLINE"
      ? "Square (Card / Online)"
      : params.paymentMethod === "BANK_TRANSFER"
        ? "Bank Transfer"
        : "Cash";

  const sandboxMode = isSquareSandboxMode();
  const baseSubject = `Refund Processed (${amountText}) — ${refCode} | Squeaky Kleaners`;
  const subject = sandboxMode ? `[SANDBOX TEST] ${baseSubject}` : baseSubject;

  const timingNote =
    params.paymentMethod === "ONLINE"
      ? "Please allow 3–5 business days for the refunded amount to appear on your original card or bank statement."
      : "Your refund has been recorded by our finance team. Please contact us if you have any questions regarding receipt of funds.";

  const text = [
    ...(sandboxMode ? [SQUARE_SANDBOX_TEXT_NOTICE, ``] : []),
    `Dear ${greeting},`,
    ``,
    `This email confirms that Squeaky Kleaners Pty Ltd has processed a refund for your ${kindLabel.toLowerCase()}.`,
    ``,
    `Refund Reference: ${params.refundPaymentId}`,
    ...(params.providerRefundId
      ? [`Square Refund ID: ${params.providerRefundId}`]
      : []),
    `Original Payment: ${params.originalPaymentId} (${kindLabel})`,
    ...(params.jobId ? [`Job Reference: ${params.jobId}`] : []),
    ...(params.serviceType ? [`Service: ${params.serviceType}`] : []),
    `Refund Method: ${methodLabel}`,
    `Refund Amount: ${amountText} (A$${exGst.toFixed(2)} ex. GST + A$${gst.toFixed(2)} GST)`,
    `Reason: ${params.reason}`,
    ``,
    timingNote,
    ``,
    `If you have any questions, please reply to this email or call us on 02 9070 3139.`,
    ``,
    `Kind regards,`,
    `Squeaky Kleaners Pty Ltd`,
    `ABN 69 671 705 552 | Sydney NSW`,
  ].join("\n");

  const bodyHtml = `
    ${sandboxMode ? SQUARE_SANDBOX_EMAIL_BANNER_HTML : ""}
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Dear <strong>${escapeHtml(greeting)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      This email confirms that <strong>Squeaky Kleaners Pty Ltd</strong> has processed a refund for your ${escapeHtml(kindLabel.toLowerCase())}.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#475569;">Refund Reference</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.refundPaymentId)}</td></tr>
      ${params.providerRefundId ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Square Refund ID</td><td style="padding:5px 0;font-family:monospace;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.providerRefundId)}</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Original Payment</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.originalPaymentId)} (${escapeHtml(kindLabel)})</td></tr>
      ${params.jobId ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Job Reference</td><td style="padding:5px 0;font-family:monospace;font-weight:600;text-align:right;color:#0a6c7a;border-top:1px solid #e2eef0;">${escapeHtml(params.jobId)}</td></tr>` : ""}
      ${params.serviceType ? `<tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Service</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.serviceType)}</td></tr>` : ""}
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Refund Method</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(methodLabel)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Reason</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.reason)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">Subtotal (ex. GST)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${exGst.toFixed(2)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;border-top:1px solid #e2eef0;">GST (10%)</td><td style="padding:5px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">A$${gst.toFixed(2)}</td></tr>
      <tr><td style="padding:8px 0 3px;color:#07222b;font-weight:700;border-top:1px solid #cde0e3;">Total Refunded (incl. GST)</td><td style="padding:8px 0 3px;font-size:16px;font-weight:800;text-align:right;color:#0a6c7a;border-top:1px solid #cde0e3;">${escapeHtml(amountText)}</td></tr>
    </table>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#475569;">
      ${escapeHtml(timingNote)}
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      If you have any questions, please reply to this email or call us on <strong>02 9070 3139</strong>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      "Refund Confirmation",
      `${amountText} Refunded — ${refCode}`,
      bodyHtml
    ),
  };
}
