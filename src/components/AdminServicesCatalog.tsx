"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  Droplets,
  Flame,
  Home,
  Layers,
  Plus,
  Search,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import { createServiceTypeAction, toggleServiceTypeActiveAction } from "@/actions/admin";
import { SERVICE_CATEGORIES } from "@/lib/services";

export interface AdminServiceItem {
  id: string;
  category: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

const SECTION_META: Record<
  string,
  {
    tagline: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  "End of Lease & Residential": {
    tagline: "72-Hr Free Re-Clean Guarantee",
    icon: Home,
  },
  "Carpet & Upholstery": {
    tagline: "110°C Steam Extraction",
    icon: Droplets,
  },
  "Junk & Rubbish Removal": {
    tagline: "Same-Day • EPA Licensed",
    icon: Truck,
  },
  "Hard Floors & Exterior": {
    tagline: "Rotary Scrub & Seal",
    icon: Layers,
  },
  "Oven & BBQ Cleaning": {
    tagline: "Heavy-Duty Carbon Strip",
    icon: Flame,
  },
  "Commercial & Strata": {
    tagline: "SWMS & SafeWork NSW",
    icon: Building2,
  },
};

export function AdminServicesCatalog({
  services,
}: {
  services: AdminServiceItem[];
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [defaultCategory, setDefaultCategory] = useState<string>(
    SERVICE_CATEGORIES[0]
  );

  const activeCount = services.filter((s) => s.isActive).length;
  const inactiveCount = services.length - activeCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (statusFilter === "ACTIVE" && !s.isActive) return false;
      if (statusFilter === "INACTIVE" && s.isActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q)
      );
    });
  }, [services, query, statusFilter]);

  const orderedSections = useMemo(() => {
    const known = new Set<string>(SERVICE_CATEGORIES);
    const extra = Array.from(
      new Set(services.map((s) => s.category).filter((c) => !known.has(c)))
    );
    const allCats = [...SERVICE_CATEGORIES, ...extra];

    return allCats
      .map((cat) => ({
        category: cat,
        items: filtered.filter((s) => s.category === cat),
        totalInCat: services.filter((s) => s.category === cat).length,
      }))
      .filter((sec) => sec.items.length > 0 || (!query && statusFilter === "ALL" && sec.totalInCat > 0));
  }, [filtered, services, query, statusFilter]);

  const openAddForCategory = (cat: string) => {
    setDefaultCategory(cat);
    setModalOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Header Controls & KPI Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0a6c7a]" />
              Services &amp; Sub-Services Directory
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Grouped by service section. Active sub-services appear in Leads,
              Quotes, and Job Board dropdowns.
            </p>
          </div>

          <button
            type="button"
            onClick={() => openAddForCategory(SERVICE_CATEGORIES[0])}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0 self-start sm:self-center"
          >
            <Plus className="w-4 h-4 text-[#f5b841]" />
            Add Sub-Service
          </button>
        </div>

        {/* Search + Status Filter Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="inline-flex items-center gap-1 bg-slate-100 rounded-full p-1 self-start">
            {(
              [
                { id: "ALL", label: `All (${services.length})` },
                { id: "ACTIVE", label: `Active (${activeCount})` },
                { id: "INACTIVE", label: `Inactive (${inactiveCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  statusFilter === f.id
                    ? "bg-[#07222b] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search service or sub-service..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>
        </div>
      </div>

      {/* Grouped Section & Sub-Service Cards (matches website 6-section mega-menu) */}
      {orderedSections.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-400">
          No services match your search filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 crm-stagger">
          {orderedSections.map(({ category, items }) => {
            const meta = SECTION_META[category] || {
              tagline: "Squeaky Kleaners Service Section",
              icon: Sparkles,
            };
            const Icon = meta.icon;
            const activeInSection = items.filter((i) => i.isActive).length;

            return (
              <div
                key={category}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3 crm-card-lift"
              >
                <div className="space-y-3">
                  {/* Branded Section Header */}
                  <div className="p-3 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-[#07222b] text-[#f5b841] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#07222b] truncate">
                          {category}
                        </h3>
                        <div className="text-[11px] font-medium text-[#0a6c7a] truncate">
                          {meta.tagline}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#cde0e3] text-[10px] font-bold text-[#07222b] shrink-0">
                      {activeInSection}/{items.length}
                    </span>
                  </div>

                  {/* Sub-Services List */}
                  <div className="divide-y divide-slate-100">
                    {items.map((st) => (
                      <div
                        key={st.id}
                        className="py-2.5 first:pt-1 last:pb-1 flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs sm:text-[13px] font-bold ${
                                st.isActive
                                  ? "text-slate-900"
                                  : "text-slate-400 line-through"
                              }`}
                            >
                              {st.name}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {st.id}
                            </span>
                          </div>
                          {st.description && (
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {st.description}
                            </p>
                          )}
                        </div>

                        <form
                          action={toggleServiceTypeActiveAction}
                          className="shrink-0"
                        >
                          <input
                            type="hidden"
                            name="serviceTypeId"
                            value={st.id}
                          />
                          <button
                            type="submit"
                            title={
                              st.isActive
                                ? "Click to deactivate sub-service"
                                : "Click to reactivate sub-service"
                            }
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition cursor-pointer ${
                              st.isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                                : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200"
                            }`}
                          >
                            {st.isActive ? "Active" : "Inactive"}
                          </button>
                        </form>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Quick Add Sub-Service Footer */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-400">
                    {items.length} sub-service{items.length === 1 ? "" : "s"}
                  </span>
                  <button
                    type="button"
                    onClick={() => openAddForCategory(category)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0a6c7a] hover:text-[#07222b] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add to Section
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Sub-Service Popup Modal (Bottom Sheet on Phone, Modal on Tablet/Desktop) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[140] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1rem)" }}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in"
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-bold">Add New Sub-Service</div>
                  <div className="text-[11px] text-[#9ed6e0]">
                    Assign under a main service section
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              action={async (fd) => {
                await createServiceTypeAction(fd);
                setModalOpen(false);
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Main Service Section *
                </label>
                <select
                  name="category"
                  defaultValue={defaultCategory}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  {SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Sub-Service Name *
                </label>
                <input
                  name="name"
                  required
                  placeholder="e.g. Solar Panel Cleaning"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Short Description (optional)
                </label>
                <textarea
                  name="description"
                  rows={2}
                  placeholder="Brief summary of what this sub-service includes..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#f5b841]" />
                  Add Sub-Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
