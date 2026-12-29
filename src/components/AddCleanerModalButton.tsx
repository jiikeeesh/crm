"use client";

import { useEffect, useState } from "react";
import { createCleanerAction } from "@/actions/cleaners";
import { Plus, Sparkles, X } from "lucide-react";

export function AddCleanerModalButton() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition"
      >
        <Plus className="w-4 h-4 text-[#f5b841]" />
        Add New Cleaner
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add New Cleaner"
          className="fixed inset-0 z-50 bg-[#07222b]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col crm-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold truncate">
                    Add New Cleaner
                  </h3>
                  <p className="text-[11px] text-[#9ed6e0]/80 truncate">
                    Auto-assigns CLN-ID and adds contractor to dispatch directory
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              action={async (fd) => {
                await createCleanerAction(fd);
                setOpen(false);
              }}
              className="p-5 overflow-y-auto space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    name="name"
                    required
                    placeholder="Contractor Full Name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Phone *
                  </label>
                  <input
                    name="phone"
                    required
                    placeholder="04XX XXX XXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    name="email"
                    type="email"
                    placeholder="cleaner@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Service Areas *
                  </label>
                  <input
                    name="serviceAreas"
                    required
                    placeholder="Bankstown, Parramatta, Inner West"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Availability (Days &amp; Working Hours / Shifts) *
                  </label>
                  <input
                    name="availability"
                    required
                    placeholder="Mon–Sat 8:00 AM – 6:00 PM"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ABN Registration Status
                  </label>
                  <select
                    name="abnStatus"
                    defaultValue="NOT_REGISTERED"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="REGISTERED">Registered</option>
                    <option value="PENDING">Pending</option>
                    <option value="NOT_REGISTERED">Not Registered</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ABN Number
                  </label>
                  <input
                    name="abnNumber"
                    placeholder="XX XXX XXX XXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cleaning Experience
                  </label>
                  <input
                    name="cleaningExperience"
                    placeholder="Commercial, Strata, End-of-Lease, Carpet, Oven..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Agreed Rate *
                  </label>
                  <input
                    name="agreedRate"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    defaultValue="35"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Rate Type
                  </label>
                  <select
                    name="rateType"
                    defaultValue="PERCENTAGE"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="PERCENTAGE">Split (%)</option>
                    <option value="FLAT">Flat (A$)</option>
                    <option value="HOURLY">Hourly (A$/hr)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Notes
                  </label>
                  <input
                    name="notes"
                    placeholder="Equipment, specialties, vehicle notes..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs"
                >
                  Save Cleaner
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
