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
} from "lucide-react";
import { hasPermission, type AuthUser, type Permission } from "@/lib/rbac";
import { logoutAction } from "@/actions/auth";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Management Dashboard",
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
    label: "Cleaners Directory",
    shortLabel: "Cleaners",
    icon: Sparkles,
    permission: "cleaners:read",
  },
  {
    href: "/cleaner",
    label: "Cleaner Portal",
    shortLabel: "Portal",
    icon: ClipboardCheck,
    permission: "cleaner:portal",
  },
  {
    href: "/notifications",
    label: "Alerts & Reminders",
    shortLabel: "Alerts",
    icon: Bell,
  },
  {
    href: "/finance",
    label: "Finance & Handover",
    shortLabel: "Finance",
    icon: Wallet,
    permission: "finance:view",
  },
  {
    href: "/admin",
    label: "Admin & RBAC",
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
  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(user, item.permission)
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f4f7fb] text-slate-900">
      {/* Desktop Left Sidebar (lg and up) */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-[#0f1f38] text-slate-200 flex-col border-r border-[#1e3a5f] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-[#1e3a5f]">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00d084] shrink-0 shadow-[0_0_8px_#00d084]" />
            <div className="text-[15px] font-bold text-white tracking-tight">
              Squeaky Kleaners
            </div>
          </div>
          <div className="text-xs text-sky-200/70 mt-1">
            squeakykleaners.com.au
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
                    ? "bg-[#046bd2] text-white shadow-sm"
                    : "text-sky-100/80 hover:bg-[#1a3154] hover:text-white"
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1e3a5f] bg-[#0b172a]">
          <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
            <span className="truncate">{user.name}</span>
          </div>
          <div className="text-[11px] text-sky-200/70 truncate font-mono">
            {user.staffCode || user.id}
            {user.username ? ` • @${user.username}` : ""}
          </div>
          <div className="flex flex-wrap gap-1 mt-2">
            {user.groups.map((g) => (
              <span
                key={g}
                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#046bd2]/25 text-sky-200 border border-[#046bd2]/50"
              >
                {g}
              </span>
            ))}
          </div>
          <form action={logoutAction} className="mt-3">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1a3154] hover:bg-[#23416e] text-xs font-medium text-sky-100 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile & Tablet Compact Top Bar (below lg) */}
      <header className="lg:hidden sticky top-0 z-40 bg-[#0f1f38]/95 backdrop-blur-md text-white border-b border-[#1e3a5f] px-4 h-14 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00d084] shrink-0" />
            <div className="text-sm font-bold tracking-tight truncate">
              Squeaky Kleaners CRM
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-sky-200/80 truncate">
            <span className="font-mono text-white font-semibold">
              {user.staffCode || user.id}
            </span>
            <span>•</span>
            <span className="truncate">{user.name}</span>
            <span>•</span>
            <span className="text-[#00d084] font-semibold">
              {user.groups.join(", ")}
            </span>
          </div>
        </div>

        <form action={logoutAction} className="shrink-0">
          <button
            type="submit"
            aria-label="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1a3154] hover:bg-[#23416e] text-xs font-medium text-sky-100 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </form>
      </header>

      {/* Main Content Area (padded at bottom on mobile/tablet so bottom nav never overlaps) */}
      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="max-w-6xl mx-auto px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8 pb-24 lg:pb-10">
          {children}
        </div>
      </main>

      {/* Mobile & Tablet Instagram-Style Bottom Navigation Bar (below lg) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch justify-around max-w-2xl mx-auto h-[68px] px-1.5">
          {visibleNav.map((item) => {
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
                    ? "text-[#046bd2]"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-9 h-7 rounded-full transition ${
                    active ? "bg-indigo-50" : ""
                  }`}
                >
                  <Icon className="w-[19px] h-[19px] shrink-0" />
                </span>
                <span className="text-[11px] font-semibold truncate max-w-full leading-none">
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
