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
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar (lg and up) */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-slate-950 text-slate-200 flex-col border-r border-slate-800 sticky top-0 h-screen">
        <div className="p-5 border-b border-slate-800">
          <div className="text-base font-bold text-white tracking-tight">
            SparkleClean CRM
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            One Record, One ID • D1 + RBAC
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              activePath === item.href ||
              (item.href !== "/" && activePath.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 bg-slate-900/50">
          <div className="text-xs font-semibold text-white truncate">
            {user.name}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {user.email}
          </div>
          <div className="flex flex-wrap gap-1 mt-2">
            {user.groups.map((g) => (
              <span
                key={g}
                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
              >
                {g}
              </span>
            ))}
          </div>
          <form action={logoutAction} className="mt-3">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile & Tablet Compact Top Bar (below lg) */}
      <header className="lg:hidden sticky top-0 z-40 bg-slate-950/95 backdrop-blur-md text-white border-b border-slate-800 px-4 h-14 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-tight truncate">
            SparkleClean CRM
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 truncate">
            <span className="truncate">{user.name}</span>
            <span>•</span>
            <span className="text-indigo-300 font-semibold">
              {user.groups.join(", ")}
            </span>
          </div>
        </div>

        <form action={logoutAction} className="shrink-0">
          <button
            type="submit"
            aria-label="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </form>
      </header>

      {/* Main Content Area (padded at bottom on mobile/tablet so bottom nav never overlaps) */}
      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="max-w-7xl mx-auto p-4 sm:p-6 pb-24 lg:pb-6">
          {children}
        </div>
      </main>

      {/* Mobile & Tablet Instagram-Style Bottom Navigation Bar (below lg) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch justify-around max-w-2xl mx-auto h-16 px-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              activePath === item.href ||
              (item.href !== "/" && activePath.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0 px-1 transition ${
                  active
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-indigo-600" />
                )}
                <Icon
                  className={`w-5 h-5 shrink-0 transition-transform ${
                    active ? "scale-110" : ""
                  }`}
                />
                <span className="text-[10px] sm:text-[11px] font-semibold truncate max-w-full">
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
