import { headers } from "next/headers";

/**
 * Resolves the public base URL used in contract links & emails.
 * Priority: NEXT_PUBLIC_APP_URL env -> current request host -> production fallback.
 */
export async function getAppBaseUrl(): Promise<string> {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");

  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host && !host.toLowerCase().endsWith(".workers.dev")) {
      const isLocal = /^(localhost|127\.|\[::1\])/.test(host);
      const proto = h.get("x-forwarded-proto") || (isLocal ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // headers() unavailable outside a request context
  }
  return "https://squeakycrm.com";
}
