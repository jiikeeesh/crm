import handler from "./.open-next/worker.js";

const worker = {
  fetch: handler.fetch,
  /**
   * Cloudflare Worker Cron Trigger (runs every 5 minutes even when nobody is logged in).
   * Automatically imports new website quotes from D1 `website_quote_leads`,
   * assigns them round-robin across the Sales team, sends thank-you emails,
   * and dispatches 2-day automated lead follow-up emails + operational reminders.
   */
  async scheduled(_controller, env, ctx) {
    const baseUrl = (env.NEXT_PUBLIC_APP_URL || "https://squeakycrm.com").replace(
      /\/$/,
      ""
    );
    const headers = {};
    if (env.CRON_SECRET) {
      headers.Authorization = `Bearer ${env.CRON_SECRET}`;
    }
    const req = new Request(`${baseUrl}/api/cron/reminders`, {
      method: "POST",
      headers,
    });
    ctx.waitUntil(
      handler.fetch(req, env, ctx).catch(() => {
        // Non-fatal scheduled sweep error
      })
    );
  },
};

export default worker;
