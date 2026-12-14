export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function isOverdue(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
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

export const JOB_STATUS_COLORS: Record<string, string> = {
  BOOKING_CONFIRMED: "bg-sky-100 text-sky-800 border-sky-200",
  CLEANER_ASSIGNED: "bg-indigo-100 text-indigo-800 border-indigo-200",
  CLEANER_NOTIFIED: "bg-purple-100 text-purple-800 border-purple-200",
  IN_PROGRESS: "bg-amber-100 text-amber-800 border-amber-200",
  COMPLETED: "bg-teal-100 text-teal-800 border-teal-200",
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
