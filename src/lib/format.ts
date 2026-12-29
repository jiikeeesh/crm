export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(
  iso: string | null | undefined,
  timeZone?: string
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat("en-AU", { ...opts, timeZone }).format(d);
    } catch {
      // Invalid timezone string — fall back below
    }
  }
  return new Intl.DateTimeFormat("en-AU", opts).format(d);
}

export const SYDNEY_TIMEZONE = "Australia/Sydney";

/**
 * Returns today's calendar date (YYYY-MM-DD) in Sydney, Australia (AEST/AEDT).
 */
export function getSydneyTodayIso(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: SYDNEY_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return date.toISOString().slice(0, 10);
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

/**
 * Parses a calendar date string (e.g. "2027-01-07", "Thu, 7 Jan 2027", "7 January 2027",
 * "Jan 7, 2027", "07/01/2027", or "2027-01-07 • Morning") into a pure YYYY-MM-DD string
 * with ZERO UTC/timezone day-shifting.
 */
export function parseCalendarDateIso(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. ISO date anywhere in string: YYYY-MM-DD
  const isoMatch = trimmed.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // 2. Day Month Year (e.g. "Thu, 7 Jan 2027" or "07 January 2027")
  const dmyTextMatch = trimmed.match(
    /\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4})\b/i
  );
  if (dmyTextMatch) {
    const day = dmyTextMatch[1].padStart(2, "0");
    const month = MONTH_NAME_MAP[dmyTextMatch[2].toLowerCase()];
    const year = dmyTextMatch[3];
    if (month) return `${year}-${month}-${day}`;
  }

  // 3. Month Day, Year (e.g. "Jan 7, 2027")
  const mdyTextMatch = trimmed.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(\d{4})\b/i
  );
  if (mdyTextMatch) {
    const month = MONTH_NAME_MAP[mdyTextMatch[1].toLowerCase()];
    const day = mdyTextMatch[2].padStart(2, "0");
    const year = mdyTextMatch[3];
    if (month) return `${year}-${month}-${day}`;
  }

  // 4. Australian DD/MM/YYYY
  const slashMatch = trimmed.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, "0");
    const month = slashMatch[2].padStart(2, "0");
    const year = slashMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  return null;
}

/**
 * Resolves a lead's preferred service date into YYYY-MM-DD by checking `preferredDate` first
 * and then falling back to any date embedded in `notes` / `when_needed` (e.g. "Timing: 2027-01-07 • Morning").
 */
export function extractPreferredDateIso(
  preferredDate?: string | null,
  notes?: string | null
): string | null {
  return parseCalendarDateIso(preferredDate) || parseCalendarDateIso(notes);
}

export function isOverdue(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const trimmed = iso.trim();
  // Date-only values (YYYY-MM-DD) compare against Sydney calendar date (AEST/AEDT)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed < getSydneyTodayIso();
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() < Date.now();
}

export const LEAD_STATUS_COLORS: Record<string, string> = {
  NEW: "bg-slate-100 text-slate-700 border-slate-200",
  CONTACTED: "bg-sky-100 text-sky-800 border-sky-200",
  FOLLOW_UP: "bg-amber-100 text-amber-800 border-amber-200",
  QUOTED: "bg-purple-100 text-purple-800 border-purple-200",
  DEPOSIT_PENDING: "bg-orange-100 text-orange-800 border-orange-200",
  BOOKED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  LOST: "bg-rose-100 text-rose-800 border-rose-200",
};

export const DEPOSIT_STATUS_COLORS: Record<string, string> = {
  UNPAID: "bg-slate-100 text-slate-700 border-slate-200",
  SUBMITTED: "bg-amber-100 text-amber-800 border-amber-200",
  VERIFIED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  EXCEPTION_APPROVED: "bg-indigo-100 text-indigo-800 border-indigo-200",
};

export const JOB_LIFECYCLE_STAGES = [
  { value: "BOOKING_CONFIRMED", label: "Booking confirmed" },
  { value: "CLEANER_ASSIGNED", label: "Cleaner assigned" },
  { value: "CLEANER_NOTIFIED", label: "Cleaner notified" },
  { value: "CLEANER_ARRIVED", label: "Cleaner arrives" },
  { value: "CLEANING_IN_PROGRESS", label: "Cleaning in progress" },
  { value: "JOB_COMPLETED", label: "Job completed" },
  { value: "FINAL_PAYMENT_CHECKED", label: "Final payment checked" },
  { value: "JOB_CLOSED", label: "Job closed" },
] as const;

export type JobLifecycleStage = (typeof JOB_LIFECYCLE_STAGES)[number]["value"];

export function normalizeJobStatus(status: string): JobLifecycleStage {
  if (status === "IN_PROGRESS") return "CLEANING_IN_PROGRESS";
  if (status === "COMPLETED") return "JOB_COMPLETED";
  const found = JOB_LIFECYCLE_STAGES.find((s) => s.value === status);
  return found ? found.value : "BOOKING_CONFIRMED";
}

export function formatJobStatus(status: string): string {
  const normalized = normalizeJobStatus(status);
  return (
    JOB_LIFECYCLE_STAGES.find((s) => s.value === normalized)?.label ||
    status.replaceAll("_", " ")
  );
}

export const JOB_STATUS_COLORS: Record<string, string> = {
  BOOKING_CONFIRMED: "bg-sky-100 text-sky-800 border-sky-200",
  CLEANER_ASSIGNED: "bg-indigo-100 text-indigo-800 border-indigo-200",
  CLEANER_NOTIFIED: "bg-purple-100 text-purple-800 border-purple-200",
  CLEANER_ARRIVED: "bg-cyan-100 text-cyan-800 border-cyan-200",
  CLEANING_IN_PROGRESS: "bg-amber-100 text-amber-800 border-amber-200",
  IN_PROGRESS: "bg-amber-100 text-amber-800 border-amber-200",
  JOB_COMPLETED: "bg-teal-100 text-teal-800 border-teal-200",
  COMPLETED: "bg-teal-100 text-teal-800 border-teal-200",
  FINAL_PAYMENT_CHECKED: "bg-lime-100 text-lime-800 border-lime-200",
  JOB_CLOSED: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export const PAYMENT_STATUS_COLORS: Record<string, string> = {
  UNPAID: "bg-slate-100 text-slate-700 border-slate-200",
  DEPOSIT_PAID: "bg-sky-100 text-sky-800 border-sky-200",
  PARTIAL: "bg-amber-100 text-amber-800 border-amber-200",
  CASH_HELD_BY_CLEANER: "bg-rose-100 text-rose-800 border-rose-200",
  REMITTANCE_PENDING: "bg-orange-100 text-orange-800 border-orange-200",
  FULLY_PAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  VERIFIED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REMITTED: "bg-emerald-100 text-emerald-800 border-emerald-200",
};
