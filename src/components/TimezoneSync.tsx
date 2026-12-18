"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const COOKIE_NAME = "sk_tz";

function getCookie(name: string): string | null {
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

/**
 * Detects the user's exact location timezone from the browser and syncs it to
 * the `sk_tz` cookie so all server-rendered timestamps match their local time.
 */
export function TimezoneSync() {
  const router = useRouter();

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!tz) return;
      const current = getCookie(COOKIE_NAME);
      if (current !== tz) {
        document.cookie = `${COOKIE_NAME}=${encodeURIComponent(tz)}; path=/; max-age=31536000; SameSite=Lax`;
        router.refresh();
      }
    } catch {
      // ignore
    }
  }, [router]);

  return null;
}
