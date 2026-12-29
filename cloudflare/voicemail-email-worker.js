/**
 * Cloudflare Email Worker for `voicemail@squeakycrm.com`
 *
 * SETUP (2 minutes in Cloudflare Dashboard):
 * 1. Go to Cloudflare Dashboard -> squeakycrm.com -> Email -> Email Routing -> Email Workers.
 * 2. Create a new Email Worker named `squeaky-voicemail-ingestor` and paste this file.
 * 3. Add Worker Environment Variables / Secrets:
 *    - CRM_WEBHOOK_SECRET = (same CRM_WEBHOOK_SECRET as your main CRM Worker)
 *    - CRM_VOICEMAIL_URL  = https://squeakycrm.com/api/webhooks/voicemail
 *    - FORWARD_COPY_TO    = Sales@squeakykleaners.com.au (optional, must be verified in Email Routing)
 * 4. Under Email Routing -> Routing Rules, route `voicemail@squeakycrm.com` -> Send to Worker `squeaky-voicemail-ingestor`.
 * 5. In Techom (or on Sales@squeakykleaners.com.au), set Extension 4001 Voicemail Email to `voicemail@squeakycrm.com`
 *    (or auto-forward Techom voicemail emails to `voicemail@squeakycrm.com`).
 */

const voicemailEmailWorker = {
  async email(message, env, ctx) {
    const rawEmail = await new Response(message.raw).text();
    const subject = message.headers.get("subject") || "New Voicemail";
    const from = message.from || "";

    // Extract first audio attachment (.wav / .mp3 / .m4a / .ogg) from MIME multipart body
    const boundaryMatch = rawEmail.match(/boundary="?([^"\r\n;]+)"?/i);
    let audioBase64 = "";
    let filename = "voicemail.wav";
    let contentType = "audio/wav";
    let plainText = "";

    if (boundaryMatch) {
      const boundary = boundaryMatch[1];
      const parts = rawEmail.split(`--${boundary}`);
      for (const part of parts) {
        const splitIdx = part.search(/\r?\n\r?\n/);
        if (splitIdx === -1) continue;
        const headers = part.slice(0, splitIdx);
        const body = part.slice(splitIdx).trim();

        if (!plainText && /content-type:\s*text\/plain/i.test(headers)) {
          plainText = body.slice(0, 800);
        }

        const isAudio =
          /content-type:\s*audio\//i.test(headers) ||
          /filename="[^"]*\.(wav|mp3|m4a|ogg)"/i.test(headers);
        if (isAudio && /base64/i.test(headers)) {
          const fnMatch = headers.match(/filename="?([^"\r\n;]+)"?/i);
          if (fnMatch) filename = fnMatch[1].trim();
          const ctMatch = headers.match(/content-type:\s*([^\r\n;]+)/i);
          if (ctMatch) contentType = ctMatch[1].trim();
          audioBase64 = body.replace(/[^A-Za-z0-9+/=]/g, "");
          break;
        }
      }
    }

    if (audioBase64) {
      const targetUrl =
        env.CRM_VOICEMAIL_URL || "https://squeakycrm.com/api/webhooks/voicemail";
      ctx.waitUntil(
        fetch(targetUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Webhook-Secret": env.CRM_WEBHOOK_SECRET || "",
          },
          body: JSON.stringify({
            from,
            subject,
            text: plainText,
            filename,
            contentType,
            audioBase64,
          }),
        })
      );
    }

    // Optional: also forward a copy to your verified Sales inbox
    if (env.FORWARD_COPY_TO) {
      try {
        await message.forward(env.FORWARD_COPY_TO);
      } catch {
        // Ignore if destination address is not yet verified in Email Routing
      }
    }
  },
};

export default voicemailEmailWorker;
