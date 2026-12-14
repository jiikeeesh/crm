import Link from "next/link";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Sparkles,
  Wallet,
  Shield,
  LogOut,
} from "lucide-react";
import { hasPermission, type AuthUser, type Permission } from "@/lib/rbac";
import { logoutAction } from "@/actions/auth";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

  const NAV_ITEMS: NavItem[] = [
    {
      href: "/dashboard",
      label: "Management Dashboard",
      icon: LayoutDashboard,
      permission: "dashboard:management",
    },
    {
      href: "/leads",
      label: "Leads & Pipeline",
      icon: Users,
      permission: "leads:read",
    },
    {
      href: "/jobs",
      label: "Job Board",
      icon: Briefcase,
      permission: "jobs:read",
    },
    {
      href: "/cleaners",
      label: "Cleaners Directory",
      icon: Sparkles,
      permission: "cleaners:read",
    },
    {
      href: "/cleaner",
      label: "Cleaner Portal",
      icon: Briefcase,
      permission: "cleaner:portal",
    },
    {
      href: "/finance",
      label: "Finance & Handover",
      icon: Wallet,
      permission: "finance:view",
    },
    {
      href: "/admin",
      label: "Admin & RBAC",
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
  const visibleNav = NAV_ITEMS.filter((item) =>
    hasPermission(user, item.permission)
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="w-64 shrink-0 bg-slate-950 text-slate-200 flex flex-col border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="text-base font-bold text-white tracking-tight">
            SparkleClean CRM
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            One Record, One ID • D1 + RBAC
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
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

      <main className="flex-1 min-w-0 overflow-auto">
        <div className="max-w-7xl mx-auto p-6">{children}</div>
      </main>
    </div>
  );
}
