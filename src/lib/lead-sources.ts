export const DEFAULT_LEAD_SOURCES = [
  "Website",
  "Google Ads",
  "Facebook / IG Ads",
  "Sales Team",
  "Phone Call",
  "SMS",
  "Referral",
  "Repeat Customer",
  "Hipages / Directory",
] as const;

const LEAD_SOURCE_COLORS: Record<string, string> = {
  Website: "bg-sky-50 text-sky-800 border-sky-200",
  "Google Ads": "bg-indigo-50 text-indigo-800 border-indigo-200",
  "Facebook / IG Ads": "bg-purple-50 text-purple-800 border-purple-200",
  "Sales Team": "bg-amber-50 text-amber-800 border-amber-200",
  "Phone Call": "bg-teal-50 text-teal-800 border-teal-200",
  SMS: "bg-emerald-50 text-emerald-800 border-emerald-200",
  "WhatsApp / SMS": "bg-emerald-50 text-emerald-800 border-emerald-200",
  Referral: "bg-lime-50 text-lime-800 border-lime-200",
  "Repeat Customer": "bg-cyan-50 text-cyan-800 border-cyan-200",
  "Hipages / Directory": "bg-orange-50 text-orange-800 border-orange-200",
};

export function getLeadSourceBadgeClass(source: string): string {
  return (
    LEAD_SOURCE_COLORS[source] || "bg-slate-100 text-slate-700 border-slate-200"
  );
}
