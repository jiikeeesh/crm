import handler from "./.open-next/worker.js";

const worker = {
  fetch: handler.fetch,
  /**
   * Cloudflare Worker Cron Trigger (runs every minute 24/7 even when nobody is logged in).
   * Automatically imports new website quotes from D1 `website_quote_leads`,
   * assigns them round-robin across the Sales team, sends thank-you emails,
   * and dispatches 2-day automated lead follow-up emails + operational reminders.
   */
  async scheduled(_controller, env, ctx) {
    const baseUrl = (env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com").replace(
      /\/$/,
      ""
    );
    const headers = {
      "User-Agent": "SqueakyCRM-Cron/1.0",
    };
    if (env.CRON_SECRET) {
      headers.Authorization = `Bearer ${env.CRON_SECRET}`;
    }

    const runSweep = async () => {
      const targetUrl = `${baseUrl}/api/cron/reminders`;
      try {
        const req = new Request(targetUrl, { method: "POST", headers });
        const res = await handler.fetch(req, env, ctx);
        const text = await res.text();
        if (res.ok) return;
        console.error(
          `[cron] internal handler.fetch returned HTTP ${res.status}: ${text.slice(0, 200)}`
        );
      } catch (err) {
        console.error("[cron] internal handler.fetch failed:", err);
      }

      // Fallback: external HTTP POST to the live Worker URL
      try {
        const res = await fetch(targetUrl, { method: "POST", headers });
        const text = await res.text();
        if (!res.ok) {
          console.error(
            `[cron] external fetch returned HTTP ${res.status}: ${text.slice(0, 200)}`
          );
        }
      } catch (err) {
        console.error("[cron] external fetch failed:", err);
      }
    };

    ctx.waitUntil(runSweep());
  },
};

export default worker;
