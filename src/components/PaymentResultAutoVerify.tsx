"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Automatically retries Square payment verification every 2 seconds (for up to 30s)
 * when the customer lands on `/payment/result?status=success&ref=PLK-...` and
 * Square is still finalizing `order.tenders`. Immediately refreshes once PAID.
 */
export function PaymentResultAutoVerify({ linkId }: { linkId: string }) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const MAX_ATTEMPTS = 15; // 15 * 2s = 30 seconds

    const check = async () => {
      if (cancelled || attempts >= MAX_ATTEMPTS) return;
      attempts++;
      try {
        const res = await fetch(
          `/api/payments/links/${encodeURIComponent(linkId)}/public-status`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; status?: string };
        if (data.ok && (data.status === "PAID" || data.status === "EXPIRED")) {
          cancelled = true;
          router.refresh();
        }
      } catch {
        // retry on next tick
      }
    };

    const interval = window.setInterval(check, 2000);
    const initial = window.setTimeout(check, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearTimeout(initial);
    };
  }, [linkId, router]);

  return null;
}
