"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Sparkles,
  Wallet,
  Shield,
  LogOut,
  ClipboardCheck,
  Bell,
  Globe,
  FileSignature,
  BarChart3,
  Calendar,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { openCommandPalette } from "@/components/CommandPalette";
import { PwaInstallButton } from "@/components/PwaInstallButton";

export type SidebarIconName =
  | "LayoutDashboard"
  | "BarChart3"
  | "Users"
  | "Briefcase"
  | "Sparkles"
  | "Wallet"
  | "Shield"
  | "ClipboardCheck"
  | "Bell"
  | "Globe"
  | "FileSignature"
  | "Search"
  | "Calendar";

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

export interface SidebarNavItem {
  href: string;
  label: string;
  iconName: SidebarIconName;
}

const STORAGE_KEY = "sk_sidebar_collapsed";
let clientCollapsedPref: boolean | null = null;

function readClientCollapsed(fallback: boolean): boolean {
  if (clientCollapsedPref !== null) return clientCollapsedPref;
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1") {
        clientCollapsedPref = true;
        return true;
      }
      if (saved === "0") {
        clientCollapsedPref = false;
        return false;
      }
    } catch {
      // ignore
    }
  }
  return fallback;
}

export function CollapsibleSidebar({
  items,
  activePath,
  initialCollapsed = false,
  user,
}: {
  items: SidebarNavItem[];
  activePath: string;
  initialCollapsed?: boolean;
  user: {
    id: string;
    name: string;
    staffCode: string | null;
    username: string | null;
    groups: string[];
  };
}) {
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readClientCollapsed(initialCollapsed)
  );
  const [animateWidth, setAnimateWidth] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [bellRinging, setBellRinging] = useState(false);
  const [hasLiveAlert, setHasLiveAlert] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setPendingHref(null), 0);
    return () => window.clearTimeout(t);
  }, [activePath]);

  useEffect(() => {
    let ringTimer: number | null = null;
    const onNewNotif = () => {
      setHasLiveAlert(true);
      setBellRinging(true);
      if (ringTimer) window.clearTimeout(ringTimer);
      ringTimer = window.setTimeout(() => setBellRinging(false), 900);
    };
    window.addEventListener("sk:new-notification", onNewNotif);
    return () => {
      window.removeEventListener("sk:new-notification", onNewNotif);
      if (ringTimer) window.clearTimeout(ringTimer);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1" || saved === "0") {
        const isCol = saved === "1";
        clientCollapsedPref = isCol;
        document.cookie = `${STORAGE_KEY}=${saved}; path=/; max-age=31536000; SameSite=Lax`;
      } else if (window.innerWidth < 1200 && clientCollapsedPref === null) {
        clientCollapsedPref = true;
        const timer = window.setTimeout(() => setCollapsed(true), 0);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // localStorage unavailable
    }
  }, []);

  const toggle = () => {
    setAnimateWidth(true);
    setCollapsed((prev) => {
      const next = !prev;
      clientCollapsedPref = next;
      const val = next ? "1" : "0";
      try {
        window.localStorage.setItem(STORAGE_KEY, val);
        document.cookie = `${STORAGE_KEY}=${val}; path=/; max-age=31536000; SameSite=Lax`;
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <>
      {pendingHref && (
        <div
          aria-hidden="true"
          className="fixed top-0 inset-x-0 z-[120] h-[3px] bg-[#0a6c7a]/20 overflow-hidden pointer-events-none"
        >
          <div className="h-full w-2/3 bg-gradient-to-r from-[#0a6c7a] via-[#f5b841] to-[#0a6c7a] crm-nav-progress" />
        </div>
      )}
      <aside
        style={{ paddingLeft: "env(safe-area-inset-left)" }}
        className={`hidden md:flex shrink-0 bg-[#07222b] text-slate-200 flex-col border-r border-[#123d4a] sticky top-0 h-[100dvh] overflow-hidden ${
          animateWidth ? "transition-[width] duration-200 ease-in-out" : ""
        } ${collapsed ? "w-[74px]" : "w-64"}`}
      >
      <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#0a6c7a]" />

      {/* Brand Header + Minimize / Maximize Button */}
      <div
        className={`border-b border-[#123d4a] ${
          collapsed ? "px-2.5 py-3.5" : "px-4 py-4"
        }`}
      >
        <div
          className={`flex items-center ${
            collapsed ? "flex-col gap-2.5" : "justify-between gap-2"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className={`${
                collapsed ? "w-10 h-10" : "w-11 h-11"
              } rounded-xl object-contain shrink-0`}
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[15px] font-extrabold text-[#f5b841] tracking-tight truncate">
                  Squeaky Kleaners
                </div>
                <div className="text-[11px] text-[#9ed6e0]/80 truncate">
                  squeakykleaners.com.au
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? "Maximize sidebar" : "Minimize sidebar"}
            title={collapsed ? "Maximize sidebar" : "Minimize sidebar"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#0e3642] hover:bg-[#144a5a] text-[#cdeaf0] hover:text-[#f5b841] transition cursor-pointer shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Quick Jump (Ctrl+K / ⌘K) */}
      <div className={collapsed ? "px-2.5 pt-2.5 flex justify-center" : "px-3.5 pt-3"}>
        <button
          type="button"
          onClick={openCommandPalette}
          aria-label="Quick Jump (Ctrl+K)"
          title="Quick Jump (Ctrl+K)"
          className={`flex items-center rounded-xl bg-[#0e3642]/80 hover:bg-[#144a5a] border border-[#1a5263] text-[#cdeaf0] hover:text-white cursor-pointer ${
            collapsed
              ? "w-11 h-11 justify-center p-0"
              : "w-full justify-between px-3 py-2 text-xs"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-[#f5b841] shrink-0" />
            {!collapsed && (
              <span className="truncate font-medium">Quick Jump...</span>
            )}
          </span>
          {!collapsed && (
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#07222b] text-[#9ed6e0] border border-[#1a5263] shrink-0">
              Ctrl K
            </kbd>
          )}
        </button>
      </div>

      {/* Navigation Links */}
      <nav
        className={`flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-1.5 ${
          collapsed ? "p-2.5 flex flex-col items-center" : "p-3.5"
        }`}
      >
        {items.map((item) => {
          const Icon = ICON_MAP[item.iconName];
          const isCurrent =
            activePath === item.href ||
            (item.href !== "/" && activePath.startsWith(item.href + "/"));
          const isPending = pendingHref === item.href;
          const active = pendingHref ? isPending : isCurrent;
          const isBell = item.iconName === "Bell";
          const showDot = isBell && hasLiveAlert && !active;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              onClick={() => {
                if (isBell) setHasLiveAlert(false);
                if (!isCurrent) setPendingHref(item.href);
              }}
              title={collapsed ? item.label : undefined}
              aria-label={item.label}
              className={`relative flex items-center rounded-xl text-sm font-medium transition-colors duration-150 ${
                collapsed
                  ? "w-11 h-11 justify-center p-0"
                  : "w-full gap-3 px-3.5 py-2.5"
              } ${
                active
                  ? "bg-[#0a6c7a] text-white shadow-sm ring-1 ring-[#f5b841]/40"
                  : "text-[#cdeaf0]/80 hover:bg-[#0e3642] hover:text-white"
              } ${isPending ? "opacity-90" : ""}`}
            >
              <span className="relative inline-flex shrink-0">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    active ? "text-[#f5b841]" : ""
                  } ${isBell && bellRinging ? "crm-bell-ring text-[#f5b841]" : ""}`}
                />
                {showDot && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#f5b841] ring-2 ring-[#07222b]" />
                )}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Footer User Card, Install App & Sign Out */}
      <div
        style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}
        className={`shrink-0 border-t border-[#123d4a] bg-[#051920] ${
          collapsed ? "p-2.5 flex flex-col items-center gap-2" : "p-4"
        }`}
      >
        {collapsed ? (
          <>
            <div
              title={`${user.name} (${user.staffCode || user.id}) — ${user.groups.join(", ")}`}
              className="w-9 h-9 rounded-full bg-[#0a6c7a] border border-[#f5b841]/50 text-[#f5b841] text-xs font-extrabold flex items-center justify-center uppercase select-none"
            >
              {user.name.slice(0, 2)}
            </div>
            <PwaInstallButton variant="sidebar" collapsed={true} />
            <form action={logoutAction} className="w-full">
              <button
                type="submit"
                aria-label="Sign Out"
                title="Sign Out"
                className="w-full flex items-center justify-center py-2 rounded-lg bg-[#0e3642] hover:bg-[#144a5a] text-[#cdeaf0] transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
              <span className="truncate">{user.name}</span>
            </div>
            <div className="text-[11px] text-[#9ed6e0]/75 truncate font-mono">
              {user.staffCode || user.id}
              {user.username ? ` • @${user.username}` : ""}
            </div>
            <div className="flex flex-wrap gap-1 mt-2">
              {user.groups.map((g) => (
                <span
                  key={g}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#f5b841]/15 text-[#f5b841] border border-[#f5b841]/40"
                >
                  {g}
                </span>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              <PwaInstallButton variant="sidebar" collapsed={false} />
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0e3642] hover:bg-[#144a5a] text-xs font-medium text-[#cdeaf0] transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </aside>
    </>
  );
}
