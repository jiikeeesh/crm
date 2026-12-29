"use client";

import { useMemo, useState } from "react";
import { Calendar, Plus } from "lucide-react";
import { createSubscriptionAction } from "@/actions/subscriptions";

const CATEGORIES = [
  "DOMAIN",
  "HOSTING",
  "EMAIL",
  "PHONE_SMS",
  "SOFTWARE",
  "INSURANCE",
  "OTHER",
] as const;

type DurationOption = "1M" | "3M" | "6M" | "1Y" | "2Y" | "CUSTOM";

const DURATION_OPTIONS: { value: DurationOption; label: string; months?: number; cycle?: string }[] = [
  { value: "1M", label: "1 Month", months: 1, cycle: "MONTHLY" },
  { value: "3M", label: "3 Months", months: 3, cycle: "QUARTERLY" },
  { value: "6M", label: "6 Months", months: 6, cycle: "HALF_YEARLY" },
  { value: "1Y", label: "1 Year", months: 12, cycle: "YEARLY" },
  { value: "2Y", label: "2 Years", months: 24, cycle: "YEARLY" },
  { value: "CUSTOM", label: "Custom End Date" },
];

function addMonthsToIso(startIso: string, months: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return "";
  const [y, m, d] = startIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  // Clamp month-end rollover (e.g. Jan 31 + 1 month -> Feb 28)
  const expectedMonth = (m - 1 + months) % 12;
  if (dt.getUTCMonth() !== (expectedMonth + 12) % 12) {
    dt.setUTCDate(0);
  }
  return dt.toISOString().slice(0, 10);
}

export function SubscriptionForm({ defaultStartDate }: { defaultStartDate: string }) {
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [duration, setDuration] = useState<DurationOption>("1Y");
  const [customEndDate, setCustomEndDate] = useState("");
  const [billingCycle, setBillingCycle] = useState("YEARLY");

  const computedEndDate = useMemo(() => {
    if (duration === "CUSTOM") return customEndDate;
    const opt = DURATION_OPTIONS.find((o) => o.value === duration);
    if (!opt?.months || !startDate) return "";
    return addMonthsToIso(startDate, opt.months);
  }, [duration, startDate, customEndDate]);

  const handleSelectDuration = (next: DurationOption) => {
    setDuration(next);
    const opt = DURATION_OPTIONS.find((o) => o.value === next);
    if (opt?.cycle) {
      setBillingCycle(opt.cycle);
    }
  };

  return (
    <form
      action={createSubscriptionAction}
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 items-end"
    >
      <input type="hidden" name="durationPeriod" value={duration} />
      {duration !== "CUSTOM" && (
        <input type="hidden" name="endDate" value={computedEndDate} />
      )}

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Subscription Name *
        </label>
        <input
          name="name"
          required
          placeholder="e.g. Cloudflare Workers, Titan Email, Domain"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Provider / Vendor
        </label>
        <input
          name="provider"
          placeholder="e.g. Cloudflare, Techom, GoDaddy"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Category
        </label>
        <select
          name="category"
          defaultValue="SOFTWARE"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Cost (AUD)
        </label>
        <input
          name="costAmount"
          type="number"
          step="0.01"
          min="0"
          placeholder="0.00"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      {/* Start Date FIRST */}
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Start Date *
        </label>
        <input
          name="startDate"
          type="date"
          required
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      {/* Time Period OR Custom End Date selector */}
      <div className="sm:col-span-2 lg:col-span-2">
        <label className="block text-xs font-medium text-slate-600 mb-1.5">
          Time Period or Custom End Date *
        </label>
        <div className="grid grid-cols-2 xs:grid-cols-3 sm:flex sm:flex-wrap gap-1.5">
          {DURATION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleSelectDuration(opt.value)}
              className={`px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer text-center ${
                duration === opt.value
                  ? "bg-[#0a6c7a] text-white border-[#0a6c7a] shadow-xs"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Computed End Date Preview OR Custom Date Picker */}
      <div>
        {duration === "CUSTOM" ? (
          <>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              End / Renewal Date * (Calendar)
            </label>
            <input
              name="endDate"
              type="date"
              required
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </>
        ) : (
          <div className="px-3 py-2 rounded-lg bg-teal-50/70 border border-teal-200">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[#0a6c7a] flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Auto End Date (Synced to Calendar)
            </div>
            <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
              {computedEndDate || "Select start date"}
            </div>
          </div>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Billing Cycle
        </label>
        <select
          name="billingCycle"
          value={billingCycle}
          onChange={(e) => setBillingCycle(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="MONTHLY">MONTHLY</option>
          <option value="QUARTERLY">QUARTERLY</option>
          <option value="HALF_YEARLY">HALF YEARLY</option>
          <option value="YEARLY">YEARLY</option>
          <option value="ONE_TIME">ONE TIME</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Account Email / Login ID
        </label>
        <input
          name="accountEmail"
          type="text"
          autoComplete="off"
          placeholder="e.g. billing@squeakykleaners.com.au"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Account Password
        </label>
        <input
          name="accountPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Subscription login password"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-2">
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Notes / Renewal Instructions
        </label>
        <input
          name="notes"
          placeholder="Card on file, billing portal URL, or renewal notes..."
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      <div className="sm:col-span-2 lg:col-span-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            name="autoRenew"
            type="checkbox"
            className="w-4 h-4 accent-[#0a6c7a]"
          />
          Auto-Renew
        </label>
        <button
          type="submit"
          disabled={!computedEndDate}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 sm:py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 text-white text-sm font-semibold rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Save Subscription
        </button>
      </div>
    </form>
  );
}
