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
} from "lucide-react";
import { hasPermission, type AuthUser, type Permission } from "@/lib/rbac";
import { logoutAction } from "@/actions/auth";
import { NotificationPoller } from "@/components/NotificationPoller";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  cleanerOnly?: boolean;
  mobileSecondary?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    shortLabel: "Home",
    icon: LayoutDashboard,
    permission: "dashboard:management",
  },
  {
    href: "/leads",
    label: "Leads & Pipeline",
    shortLabel: "Leads",
    icon: Users,
    permission: "leads:read",
  },
  {
    href: "/jobs",
    label: "Job Board",
    shortLabel: "Jobs",
    icon: Briefcase,
    permission: "jobs:read",
  },
  {
    href: "/cleaners",
    label: "Cleaners",
    shortLabel: "Cleaners",
    icon: Sparkles,
    permission: "cleaners:manage",
    mobileSecondary: true,
  },
  {
    href: "/cleaner",
    label: "Cleaner Portal",
    shortLabel: "Portal",
    icon: ClipboardCheck,
    permission: "cleaner:portal",
    cleanerOnly: true,
  },
  {
    href: "/finance",
    label: "Finance",
    shortLabel: "Finance",
    icon: Wallet,
    permission: "finance:view",
  },
  {
    href: "/websites-seo",
    label: "Websites & SEO",
    shortLabel: "Web & SEO",
    icon: Globe,
    permission: "websites_seo:manage",
    mobileSecondary: true,
  },
  {
    href: "/contracts",
    label: "Contracts",
    shortLabel: "Contracts",
    icon: FileSignature,
    permission: "contracts:manage",
    mobileSecondary: true,
  },
  {
    href: "/notifications",
    label: "Alerts",
    shortLabel: "Alerts",
    icon: Bell,
    mobileSecondary: true,
  },
  {
    href: "/admin",
    label: "Admin",
    shortLabel: "Admin",
    icon: Shield,
    permission: "admin:manage",
  },
];

export function AppShell({
  user,
  activePath,
  children,
}: {
  user: AuthUser;
  activePath: string;
  children: React.ReactNode;
}) {
  const isCleaner =
    user.groups.includes("CLEANER") || user.groups.includes("DEVELOPER");

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.cleanerOnly && !isCleaner) return false;
    return !item.permission || hasPermission(user, item.permission);
  });

  // Keep mobile bottom bar crisp (max 5 items like Instagram):
  // If user has > 5 nav items (e.g. Owner/Manager), move Cleaners & Alerts icons to the top bar.
  const useCompactBottomNav = visibleNav.length > 5;
  const bottomNavItems = useCompactBottomNav
    ? visibleNav.filter((item) => !item.mobileSecondary)
    : visibleNav;
  const topBarShortcuts = useCompactBottomNav
    ? visibleNav.filter((item) => item.mobileSecondary)
    : [];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f3f8f8] text-slate-900">
      <NotificationPoller userId={user.id} />
      {/* Desktop Left Sidebar (lg and up) — Squeaky Kleaners Logo Teal & Gold Theme */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-[#07222b] text-slate-200 flex-col border-r border-[#123d4a] sticky top-0 h-screen">
        <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#0a6c7a]" />
        <div className="px-5 py-4 border-b border-[#123d4a]">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className="w-11 h-11 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold text-[#f5b841] tracking-tight truncate">
                Squeaky Kleaners
              </div>
              <div className="text-[11px] text-[#9ed6e0]/80 truncate">
                squeakykleaners.com.au
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              activePath === item.href ||
              (item.href !== "/" && activePath.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-[#0a6c7a] text-white shadow-sm ring-1 ring-[#f5b841]/40"
                    : "text-[#cdeaf0]/80 hover:bg-[#0e3642] hover:text-white"
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    active ? "text-[#f5b841]" : ""
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#123d4a] bg-[#051920]">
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
          <form action={logoutAction} className="mt-3">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0e3642] hover:bg-[#144a5a] text-xs font-medium text-[#cdeaf0] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile & Tablet Compact Top Bar (below lg) */}
      <header className="lg:hidden sticky top-0 z-40 bg-[#07222b]/95 backdrop-blur-md text-white border-b border-[#123d4a] px-4 h-14 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <div className="text-sm font-extrabold text-[#f5b841] tracking-tight truncate">
              Squeaky Kleaners
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[#9ed6e0]/80 truncate">
            <span className="font-mono text-white font-semibold">
              {user.staffCode || user.id}
            </span>
            <span>•</span>
            <span className="text-[#f5b841] font-semibold">
              {user.groups.join(", ")}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {topBarShortcuts.map((item) => {
            const Icon = item.icon;
            const active =
              activePath === item.href ||
              activePath.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                title={item.label}
                className={`inline-flex items-center justify-center w-9 h-9 rounded-lg transition ${
                  active
                    ? "bg-[#0a6c7a] text-[#f5b841] ring-1 ring-[#f5b841]/50"
                    : "bg-[#0e3642] text-[#cdeaf0] hover:bg-[#144a5a]"
                }`}
              >
                <Icon className="w-4 h-4" />
              </Link>
            );
          })}

          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="Sign Out"
              title="Sign Out"
              className="inline-flex items-center justify-center w-9 h-9 sm:w-auto sm:px-2.5 gap-1.5 rounded-lg bg-[#0e3642] hover:bg-[#144a5a] text-xs font-medium text-[#cdeaf0] transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </form>
        </div>
      </header>

      {/* Main Content Area (padded at bottom on mobile/tablet so bottom nav never overlaps) */}
      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="max-w-6xl mx-auto px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8 pb-24 lg:pb-10">
          {children}
        </div>
      </main>

      {/* Mobile & Tablet Clean 5-Tab Instagram-Style Bottom Navigation Bar (below lg) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch justify-around max-w-xl mx-auto h-[68px] px-2">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              activePath === item.href ||
              (item.href !== "/" && activePath.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex-1 flex flex-col items-center justify-center gap-1 min-w-0 px-1 transition ${
                  active
                    ? "text-[#0a6c7a]"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-7 rounded-full transition ${
                    active ? "bg-[#e9f6f8] ring-1 ring-[#f5b841]/60" : ""
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                </span>
                <span className="text-[11px] font-semibold leading-none">
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
