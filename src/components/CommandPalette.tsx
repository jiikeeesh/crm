"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Sparkles,
  Wallet,
  Shield,
  ClipboardCheck,
  Bell,
  Globe,
  FileSignature,
  BarChart3,
  Calendar,
  Search,
  CornerDownLeft,
  RefreshCw,
  ArrowUp,
  X,
} from "lucide-react";
import type { SidebarIconName, SidebarNavItem } from "./CollapsibleSidebar";

const ICON_MAP: Record<
  SidebarIconName,
  React.ComponentType<{ className?: string }>
> = {
  LayoutDashboard,
  BarChart3,
  Users,
  Briefcase,
  Sparkles,
  Wallet,
  Shield,
  ClipboardCheck,
  Bell,
  Globe,
  FileSignature,
  Search,
  Calendar,
};

const ROUTE_KEYWORDS: Record<string, string> = {
  "/dashboard": "home overview kpi management revenue",
  "/sales": "sales desk ringotel calls leads pipeline",
  "/designer": "designer desk seo gsc google search console",
  "/analytics": "charts reports revenue gsc search console metrics",
  "/leads": "enquiries quote deposit square pipeline customers",
  "/jobs": "job board dispatch schedule bookings cleaner",
  "/calendar": "calendar schedule dates agenda follow-ups due",
  "/cleaners": "subcontractors staff directory team",
  "/cleaner": "my jobs portal payout photos qr",
  "/finance": "money cash commissions invoices square payments gst",
  "/contracts": "agreements subcontractor nepal role schedule sign pdf",
  "/websites-seo": "websites seo tasks design marketing",
  "/seo": "seo google search console keywords rankings serp ctr",
  "/notifications": "alerts bell messages unread",
  "/admin": "settings users roles permissions approvals r2 photos square smtp",
};

interface PaletteEntry {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  iconName?: SidebarIconName;
  actionType: "route" | "refresh" | "top";
  href?: string;
}

export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sk:open-command-palette"));
  }
}

export function CommandPaletteButton({
  className = "",
}: {
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Quick Jump (Ctrl+K)"
      title="Quick Jump (Ctrl+K)"
      className={
        className ||
        "inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#0e3642] text-[#cdeaf0] hover:bg-[#144a5a] hover:text-[#f5b841] transition cursor-pointer"
      }
    >
      <Search className="w-4 h-4" />
    </button>
  );
}

export function CommandPalette({ items }: { items: SidebarNavItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const entries = useMemo<PaletteEntry[]>(() => {
    const navEntries: PaletteEntry[] = items.map((item) => ({
      id: `nav:${item.href}`,
      label: item.label,
      subtitle: item.href,
      keywords: `${item.label} ${item.href} ${ROUTE_KEYWORDS[item.href] || ""}`.toLowerCase(),
      iconName: item.iconName,
      actionType: "route",
      href: item.href,
    }));

    const utilityEntries: PaletteEntry[] = [
      {
        id: "util:refresh",
        label: "Refresh Current Page",
        subtitle: "Reload latest live CRM data",
        keywords: "refresh reload sync data latest",
        actionType: "refresh",
      },
      {
        id: "util:top",
        label: "Scroll to Top",
        subtitle: "Jump to the top of this page",
        keywords: "scroll top up",
        actionType: "top",
      },
    ];

    return [...navEntries, ...utilityEntries];
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    const tokens = q.split(/\s+/).filter(Boolean);
    return entries.filter((entry) =>
      tokens.every((t) => entry.keywords.includes(t))
    );
  }, [entries, query]);

  const safeSelectedIndex =
    filtered.length === 0 ? 0 : Math.min(selectedIndex, filtered.length - 1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setSelectedIndex(0);
          }
          return next;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };

    const onCustomOpen = () => {
      setQuery("");
      setSelectedIndex(0);
      setOpen(true);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("sk:open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("sk:open-command-palette", onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(t);
  }, [open]);

  const executeEntry = (entry: PaletteEntry) => {
    setOpen(false);
    if (entry.actionType === "route" && entry.href) {
      router.push(entry.href);
    } else if (entry.actionType === "refresh") {
      router.refresh();
    } else if (entry.actionType === "top") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Jump Command Palette"
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[12vh] px-4 bg-[#07222b]/55 backdrop-blur-xs crm-backdrop-in"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden crm-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
          <Search className="w-4 h-4 text-[#0a6c7a] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  filtered.length === 0
                    ? 0
                    : (prev - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter" && filtered[safeSelectedIndex]) {
                e.preventDefault();
                executeEntry(filtered[safeSelectedIndex]);
              }
            }}
            placeholder="Jump to a page or action (e.g. Leads, Finance, Contracts)..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 !border-0 !shadow-none !p-0 focus:!ring-0"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close quick jump"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No matching pages for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((entry, idx) => {
              const isSelected = idx === safeSelectedIndex;
              const NavIcon = entry.iconName ? ICON_MAP[entry.iconName] : null;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeEntry(entry)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer ${
                    isSelected
                      ? "bg-[#e9f6f8] text-[#07222b] ring-1 ring-[#0a6c7a]/25"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "bg-[#0a6c7a] text-[#f5b841]"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {NavIcon ? (
                        <NavIcon className="w-4 h-4" />
                      ) : entry.actionType === "refresh" ? (
                        <RefreshCw className="w-4 h-4" />
                      ) : (
                        <ArrowUp className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {entry.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry.subtitle}
                      </div>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0a6c7a] bg-white px-2 py-0.5 rounded-md border border-[#0a6c7a]/20 shrink-0">
                      Open <CornerDownLeft className="w-3 h-3" />
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                ↑↓
              </kbd>{" "}
              navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                ↵
              </kbd>{" "}
              open
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-700">
                Esc
              </kbd>{" "}
              close
            </span>
          </div>
          <span className="text-[#0a6c7a] font-semibold">Quick Jump</span>
        </div>
      </div>
    </div>
  );
}
