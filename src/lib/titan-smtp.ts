import tls from "node:tls";

export type TitanSenderProfile = "SALES" | "NOREPLY";

interface TitanEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  senderProfile?: TitanSenderProfile;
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

function buildMimeMessage(params: {
  fromAddress: string;
  fromName: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}): string {
  const boundary = `sk_alt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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

  if (params.html) {
    headers.push(
      `Content-Type: multipart/alternative; boundary="${boundary}"`
    );
    const parts = [
      `--${boundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      encodeBase64Utf8(params.text),
      `--${boundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      encodeBase64Utf8(params.html),
      `--${boundary}--`,
    ];
    return `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  }

  headers.push(
    `Content-Type: text/plain; charset="UTF-8"`,
    `Content-Transfer-Encoding: base64`
  );
  return `${headers.join("\r\n")}\r\n\r\n${encodeBase64Utf8(params.text)}`;
}

/**
 * Sends an email via Titan Email SMTP over implicit SSL/TLS (smtp.titan.email:465).
 * Uses node:tls directly so it works in both Next.js Node.js and Cloudflare Workers (nodejs_compat).
 */
export async function sendTitanEmail(
  input: TitanEmailInput
): Promise<TitanEmailResult> {
  // Use Hostinger Mail HTTPS API for no-reply@squeakycrm.com (works natively on Cloudflare Workers)
  if (
    input.senderProfile === "NOREPLY" &&
    process.env.HOSTINGER_MAIL_API_KEY &&
    process.env.HOSTINGER_MAILBOX_ID
  ) {
    return sendHostingerMailApi(input);
  }

  const useNoReply =
    input.senderProfile === "NOREPLY" &&
    Boolean(process.env.TITAN_NOREPLY_USER && process.env.TITAN_NOREPLY_PASS);
  const host = (
    useNoReply
      ? process.env.TITAN_NOREPLY_HOST || "smtp.hostinger.com"
      : process.env.TITAN_SMTP_HOST || "smtp.titan.email"
  ).trim();
  const port = Number(
    useNoReply
      ? process.env.TITAN_NOREPLY_PORT || 465
      : process.env.TITAN_SMTP_PORT || 465
  );
  const user = (
    useNoReply
      ? process.env.TITAN_NOREPLY_USER || ""
      : process.env.TITAN_SMTP_USER || ""
  ).trim();
  const pass = useNoReply
    ? process.env.TITAN_NOREPLY_PASS || ""
    : process.env.TITAN_SMTP_PASS || "";
  const fromName = (
    useNoReply
      ? process.env.TITAN_NOREPLY_FROM_NAME || "Squeaky Kleaners CRM"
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
  options?: { isNoReply?: boolean }
): string {
  const footerLine = options?.isNoReply
    ? `This is an automated no-reply email. Need help? Contact <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.`
    : `Need help or want to reschedule? Contact <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.`;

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
            <td style="background:#f3f8f8;padding:16px 28px;border-top:1px solid #d9e7e9;font-size:12px;color:#475569;line-height:1.6;">
              ${footerLine}<br/>
              <span style="color:#64748b;">Squeaky Kleaners &bull; Greater Sydney, Australia</span>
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
      Great news! Your cleaner has accepted and been assigned to your upcoming cleaning service.
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#64748B;">Booking ID</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#046BD2;">${escapeHtml(params.jobId)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Assigned Cleaner</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;">${escapeHtml(params.cleanerName)}</td></tr>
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
  amount: number;
  paymentKind: string;
  paymentMethod: string;
  reference?: string | null;
}): { subject: string; text: string; html: string } {
  const refCode = params.jobId || params.leadId || "Squeaky Kleaners";
  const amountFormatted = `A$${params.amount.toFixed(2)}`;
  const kindLabel =
    params.paymentKind === "DEPOSIT" ? "Advance Deposit" : "Service Payment";
  const methodLabel =
    params.paymentMethod === "CASH_TO_CLEANER" || params.paymentMethod === "HAND_CASH"
      ? "Cash (Paid to Cleaner)"
      : params.paymentMethod === "CASH_TO_COMPANY"
        ? "Cash (Paid to Company)"
        : "Online Payment";

  const subject = `Payment Received (${amountFormatted}) — ${refCode} | Squeaky Kleaners`;
  const text = [
    `Hi ${params.customerName},`,
    ``,
    `Thank you! We have received your payment for your Squeaky Kleaners service.`,
    ``,
    `Reference: ${refCode}`,
    `Amount Received: ${amountFormatted}`,
    `Payment Type: ${kindLabel}`,
    `Method: ${methodLabel}`,
    params.reference ? `Receipt / Ref: ${params.reference}` : null,
    ``,
    `Please keep this email as your payment confirmation.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
  ]
    .filter(Boolean)
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      Thank you! We have received your payment. Here are your receipt details:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:16px;margin-bottom:18px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#166534;">Amount Received</td><td style="padding:5px 0;font-weight:800;font-size:16px;text-align:right;color:#15803D;">${escapeHtml(amountFormatted)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">Booking / Reference</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0F1F38;">${escapeHtml(refCode)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">Payment Type</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(kindLabel)}</td></tr>
      <tr><td style="padding:5px 0;color:#475569;">Method</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(methodLabel)}</td></tr>
      ${
        params.reference
          ? `<tr><td style="padding:5px 0;color:#475569;">Transaction Ref</td><td style="padding:5px 0;font-family:monospace;font-weight:600;text-align:right;">${escapeHtml(params.reference)}</td></tr>`
          : ""
      }
    </table>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Thank you for choosing Squeaky Kleaners. Please keep this email for your records.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml("Payment Received", "Payment Confirmation", bodyHtml),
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
            <td style="background-color:#f3f8f8;padding:18px 28px;border-top:1px solid #d9e7e9;font-size:12px;line-height:1.6;color:#475569;">
              <div>
                This is an automated no-reply email. Having trouble signing in? Contact
                <a href="mailto:sales@squeakykleaners.com.au" style="color:#0a6c7a;text-decoration:none;font-weight:600;">sales@squeakykleaners.com.au</a>.
              </div>
              <div style="margin-top:6px;color:#64748b;">
                Squeaky Kleaners &bull; Greater Sydney, Australia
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
  paymentUrlOrDetails: string;
  provider: string;
}): { subject: string; text: string; html: string } {
  const isDeposit = params.purpose.toUpperCase() === "DEPOSIT";
  const amountFormatted = `A$${params.amount.toFixed(2)}`;
  const isClickableUrl =
    params.paymentUrlOrDetails.startsWith("http://") ||
    params.paymentUrlOrDetails.startsWith("https://");

  const subject = isDeposit
    ? `Action Required: ${amountFormatted} Advance Deposit to Confirm Your Booking (${params.refTag}) — Squeaky Kleaners`
    : `Payment Request (${amountFormatted}) for Your Cleaning Service (${params.refTag}) — Squeaky Kleaners`;

  const text = [
    `Hi ${params.customerName},`,
    ``,
    isDeposit
      ? `Thank you for choosing Squeaky Kleaners! To lock in your booking, please complete your ${amountFormatted} advance deposit using the details below.`
      : `Thank you for choosing Squeaky Kleaners! Please complete your remaining balance payment of ${amountFormatted} using the details below.`,
    ``,
    `Booking / Lead Ref: ${params.refTag}`,
    `Payment Ref: ${params.linkId}`,
    params.serviceType ? `Service: ${params.serviceType}` : null,
    params.serviceAddress ? `Address: ${params.serviceAddress}` : null,
    params.quotedTotal && params.quotedTotal > 0
      ? `Total Quote: A$${params.quotedTotal.toFixed(2)}`
      : null,
    `Amount Due Now: ${amountFormatted}`,
    `Link Validity: Expires in 30 minutes`,
    ``,
    isClickableUrl
      ? `Pay Online Here (Stripe): ${params.paymentUrlOrDetails}`
      : `Payment Details: ${params.paymentUrlOrDetails}`,
    ``,
    `Once paid, our system automatically verifies your Stripe payment and confirms your booking right away.`,
    ``,
    `Warm regards,`,
    `Squeaky Kleaners Team`,
    `sales@squeakykleaners.com.au`,
  ]
    .filter(Boolean)
    .join("\n");

  const qrImgUrl = isClickableUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=6&data=${encodeURIComponent(params.paymentUrlOrDetails)}`
    : "";

  const paymentBlockHtml = isClickableUrl
    ? `<div style="text-align:center;margin:20px 0;">
        <a href="${escapeHtml(params.paymentUrlOrDetails)}" style="display:inline-block;padding:13px 26px;background:#0a6c7a;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
          Pay ${escapeHtml(amountFormatted)} with Stripe &rarr;
        </a>
        <div style="margin:16px auto 8px;padding:12px;display:inline-block;background:#FFFFFF;border:1px solid #cde0e3;border-radius:12px;">
          <img src="${qrImgUrl}" alt="Scan QR code to pay with Stripe" width="180" height="180" style="display:block;width:180px;height:180px;border:0;" />
          <div style="font-size:11px;color:#475569;margin-top:6px;font-weight:600;">Or scan this QR code with your phone</div>
        </div>
        <div style="font-size:11px;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:8px 12px;margin:10px auto 0;max-width:420px;">
          <strong>Note:</strong> For your security, this Stripe payment link &amp; QR code expires in <strong>30 minutes</strong>. Payment is verified automatically once completed.
        </div>
        <div style="font-size:11px;color:#64748B;margin-top:8px;word-break:break-all;">
          ${escapeHtml(params.paymentUrlOrDetails)}
        </div>
      </div>`
    : `<div style="background:#e9f6f8;border:1px solid #9ed6e0;border-radius:12px;padding:14px 16px;margin:18px 0;font-size:13px;color:#07222b;">
        <div style="font-weight:700;margin-bottom:4px;">Payment Instructions (${escapeHtml(params.provider)})</div>
        <div style="font-family:monospace;font-size:13px;word-break:break-word;">${escapeHtml(params.paymentUrlOrDetails)}</div>
      </div>`;

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>,
    </p>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        isDeposit
          ? `Thank you for booking with Squeaky Kleaners! To lock in your slot and dispatch your cleaner, please complete your <strong>${escapeHtml(amountFormatted)} advance deposit</strong> ($100 + 10% GST).`
          : `Thank you for choosing Squeaky Kleaners! Please complete your remaining balance of <strong>${escapeHtml(amountFormatted)}</strong>.`
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:16px;margin-bottom:14px;font-size:13px;">
      <tr><td style="padding:5px 0;color:#64748B;">Booking / Lead Ref</td><td style="padding:5px 0;font-weight:700;text-align:right;color:#0a6c7a;">${escapeHtml(params.refTag)}</td></tr>
      <tr><td style="padding:5px 0;color:#64748B;">Payment Ref</td><td style="padding:5px 0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(params.linkId)}</td></tr>
      ${params.serviceType ? `<tr><td style="padding:5px 0;color:#64748B;">Service</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.serviceType)}</td></tr>` : ""}
      ${params.serviceAddress ? `<tr><td style="padding:5px 0;color:#64748B;">Address</td><td style="padding:5px 0;font-weight:600;text-align:right;">${escapeHtml(params.serviceAddress)}</td></tr>` : ""}
      ${params.quotedTotal && params.quotedTotal > 0 ? `<tr><td style="padding:5px 0;color:#64748B;">Total Quote</td><td style="padding:5px 0;font-weight:600;text-align:right;">A$${params.quotedTotal.toFixed(2)}</td></tr>` : ""}
      <tr><td style="padding:6px 0;color:#0F1F38;font-weight:700;">Amount Due Now</td><td style="padding:6px 0;font-weight:800;font-size:16px;text-align:right;color:#046BD2;">${escapeHtml(amountFormatted)}</td></tr>
    </table>
    ${paymentBlockHtml}
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Once paid, simply reply to this email with your payment reference or receipt screenshot so we can confirm your booking immediately.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedHtml(
      isDeposit ? "Advance Deposit Request" : "Balance Payment Request",
      "Squeaky Kleaners Payment",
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
}) {
  const greeting = params.customerName.trim() || "Valued Customer";
  const isPaid = params.status === "PAID";
  const amountLabel = `A$${params.total.toFixed(2)} ${params.currency}`;
  const subject = isPaid
    ? `Squeaky Kleaners Tax Invoice ${params.invoiceNumber} — Paid (${amountLabel})`
    : `Squeaky Kleaners Invoice ${params.invoiceNumber} — ${amountLabel}`;

  const textLines = [
    `Hi ${greeting},`,
    ``,
    isPaid
      ? `Thank you for your payment! Here is your official Squeaky Kleaners Tax Invoice.`
      : `Please find your Squeaky Kleaners invoice below.`,
    ``,
    `Invoice Number: ${params.invoiceNumber}`,
    `Stripe Reference: ${params.invoiceId}`,
    ...(params.jobId ? [`Job Reference: ${params.jobId}`] : []),
    ...(params.description ? [`Details: ${params.description}`] : []),
    `Status: ${params.status}`,
    `Total: ${amountLabel}`,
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
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        isPaid
          ? "Thank you for your payment! Your official <strong>Squeaky Kleaners</strong> Stripe Tax Invoice is ready below."
          : "Please find your <strong>Squeaky Kleaners</strong> invoice details below. You can view and pay securely online via Stripe."
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f8;border:1px solid #cde0e3;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;">
      <tr><td style="padding:6px 0;color:#475569;">Invoice Number</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#07222b;">${escapeHtml(params.invoiceNumber)}</td></tr>
      ${params.jobId ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Job Reference</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#0a6c7a;border-top:1px solid #e2eef0;">${escapeHtml(params.jobId)}</td></tr>` : ""}
      ${params.description ? `<tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Description</td><td style="padding:6px 0;font-weight:600;text-align:right;color:#0f172a;border-top:1px solid #e2eef0;">${escapeHtml(params.description)}</td></tr>` : ""}
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Status</td><td style="padding:6px 0;font-weight:700;text-align:right;color:${isPaid ? "#15803d" : "#b45309"};border-top:1px solid #e2eef0;">${escapeHtml(params.status)}</td></tr>
      <tr><td style="padding:6px 0;color:#475569;border-top:1px solid #e2eef0;">Total Amount</td><td style="padding:6px 0;font-size:16px;font-weight:800;text-align:right;color:#07222b;border-top:1px solid #e2eef0;">${escapeHtml(amountLabel)}</td></tr>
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
      isPaid ? "Tax Invoice (Paid)" : "Stripe Invoice",
      "Billing & Invoices",
      bodyHtml
    ),
  };
}
