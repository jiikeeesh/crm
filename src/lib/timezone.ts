import { cookies, headers } from "next/headers";
import { formatDateTime } from "@/lib/format";

export const TIMEZONE_COOKIE_NAME = "sk_tz";
const DEFAULT_TIMEZONE = "Australia/Sydney";

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the visitor's local IANA timezone using:
 * 1. Browser-detected `sk_tz` cookie (exact OS/location timezone)
 * 2. Cloudflare geolocation header `x-user-tz` / `cf-timezone`
 * 3. Fallback: Australia/Sydney
 */
export async function getRequestTimeZone(): Promise<string> {
  try {
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get(TIMEZONE_COOKIE_NAME)?.value?.trim();
    if (fromCookie) {
      const decoded = decodeURIComponent(fromCookie);
      if (isValidTimeZone(decoded)) return decoded;
    }
  } catch {
    // cookies() unavailable
  }

  try {
    const h = await headers();
    const fromHeader = (
      h.get("x-user-tz") ||
      h.get("cf-timezone") ||
      ""
    ).trim();
    if (fromHeader && isValidTimeZone(fromHeader)) {
      return fromHeader;
    }
  } catch {
    // headers() unavailable
  }

  return DEFAULT_TIMEZONE;
}

/**
 * Returns a request-scoped date/time formatter bound to the visitor's local timezone.
 */
export async function getDateTimeFormatter(): Promise<
  (iso: string | null | undefined) => string
> {
  const tz = await getRequestTimeZone();
  return (iso) => formatDateTime(iso, tz);
}
