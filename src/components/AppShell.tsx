import Link from "next/link";
import { cookies } from "next/headers";
import {
  LayoutDashboard,
  BarChart3,
  Users,
  Briefcase,
  Sparkles,
  Wallet,
  Shield,
  LogOut,
  ClipboardCheck,
  Bell,
  Calendar,
  Globe,
  Search,
} from "lucide-react";
import { hasPermission, type AuthUser, type Permission } from "@/lib/rbac";
import { logoutAction } from "@/actions/auth";
import { NotificationPoller } from "@/components/NotificationPoller";
import { TimezoneSync } from "@/components/TimezoneSync";
import {
  CommandPalette,
  CommandPaletteButton,
} from "@/components/CommandPalette";
import {
  CollapsibleSidebar,
  type SidebarIconName,
} from "@/components/CollapsibleSidebar";
import { PwaInstallButton } from "@/components/PwaInstallButton";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  iconName: SidebarIconName;
  permission?: Permission;
  cleanerOnly?: boolean;
  designOnly?: boolean;
  salesOnly?: boolean;
  ownerOrDevOnly?: boolean;
  hideForManagement?: boolean;
  hideIfHasAnalytics?: boolean;
  hideIfHasJobs?: boolean;
  mobileSecondary?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    shortLabel: "Home",
    icon: LayoutDashboard,
    iconName: "LayoutDashboard",
    permission: "dashboard:management",
  },
  {
    href: "/analytics",
    label: "Analytics",
    shortLabel: "Analytics",
    icon: BarChart3,
    iconName: "BarChart3",
    permission: "analytics:view",
  },
  {
    href: "/sales",
    label: "Dashboard",
    shortLabel: "Home",
    icon: LayoutDashboard,
    iconName: "LayoutDashboard",
    permission: "leads:read",
    salesOnly: true,
  },
  {
    href: "/designer",
    label: "Dashboard",
    shortLabel: "Home",
    icon: LayoutDashboard,
    iconName: "LayoutDashboard",
    permission: "websites_seo:manage",
    designOnly: true,
  },
  {
    href: "/leads",
    label: "Leads",
    shortLabel: "Leads",
    icon: Users,
    iconName: "Users",
    permission: "leads:read",
    hideIfHasJobs: true,
  },
  {
    href: "/jobs",
    label: "Operations",
    shortLabel: "Ops",
    icon: Briefcase,
    iconName: "Briefcase",
    permission: "jobs:read",
  },
  {
    href: "/cleaners",
    label: "Cleaners",
    shortLabel: "Cleaners",
    icon: Sparkles,
    iconName: "Sparkles",
    permission: "cleaners:read",
    mobileSecondary: true,
  },
  {
    href: "/cleaner",
    label: "My Jobs",
    shortLabel: "Jobs",
    icon: ClipboardCheck,
    iconName: "ClipboardCheck",
    permission: "cleaner:portal",
    cleanerOnly: true,
  },
  {
    href: "/finance",
    label: "Billing & Legal",
    shortLabel: "Billing",
    icon: Wallet,
    iconName: "Wallet",
    permission: "finance:view",
  },
  {
    href: "/websites-seo",
    label: "Design & Web",
    shortLabel: "Design",
    icon: Globe,
    iconName: "Globe",
    permission: "websites_seo:manage",
    designOnly: true,
    mobileSecondary: true,
  },
  {
    href: "/seo",
    label: "SEO Studio",
    shortLabel: "SEO",
    icon: Search,
    iconName: "Search",
    permission: "seo:hub",
    hideIfHasAnalytics: true,
  },
  {
    href: "/calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    icon: Calendar,
    iconName: "Calendar",
    permission: "calendar:view",
    hideForManagement: true,
  },
  {
    href: "/notifications",
    label: "Notifications",
    shortLabel: "Alerts",
    icon: Bell,
    iconName: "Bell",
    hideForManagement: true,
    mobileSecondary: true,
  },
  {
    href: "/admin",
    label: "Settings",
    shortLabel: "Settings",
    icon: Shield,
    iconName: "Shield",
    permission: "admin:manage",
  },
];

export async function AppShell({
  user,
  activePath,
  children,
}: {
  user: AuthUser;
  activePath: string;
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const initialCollapsed =
    cookieStore.get("sk_sidebar_collapsed")?.value === "1";
  const canManageCleaners = hasPermission(user, "cleaners:manage");
  const isManagement = hasPermission(user, "dashboard:management");
  const isCleanerOnlyNav =
    user.groups.includes("CLEANER") && !canManageCleaners;
  const isDesigner = user.groups.includes("DESIGN");
  const isSales = user.groups.includes("SALES_REP");
  const isOwnerOrDev =
    user.groups.includes("OWNER") || user.groups.includes("DEVELOPER");
  const hasAnalyticsView = hasPermission(user, "analytics:view");
  const hasJobsRead = hasPermission(user, "jobs:read");
  const hasLeadsRead = hasPermission(user, "leads:read");
  const hasFinanceView = hasPermission(user, "finance:view");
  const hasContractsManage = hasPermission(user, "contracts:manage");
  const jobBoardHref = hasLeadsRead ? "/leads" : "/jobs";
  const billingHref = hasFinanceView ? "/finance" : "/contracts";

  // Single merged primary Dashboard href when a user holds 2+ roles
  // Priority: Management (/dashboard) -> Sales (/sales) -> Design (/designer)
  const primaryDashboardHref = isManagement
    ? "/dashboard"
    : isSales && hasLeadsRead
      ? "/sales"
      : isDesigner && hasPermission(user, "websites_seo:manage")
        ? "/designer"
        : null;

  let effectiveActivePath = activePath;
  if (
    primaryDashboardHref &&
    (activePath === "/dashboard" ||
      activePath === "/sales" ||
      activePath === "/designer")
  ) {
    effectiveActivePath = primaryDashboardHref;
  } else if (
    hasJobsRead &&
    (activePath === "/jobs" ||
      activePath === "/leads" ||
      activePath.startsWith("/jobs/") ||
      activePath.startsWith("/leads/"))
  ) {
    effectiveActivePath = jobBoardHref;
  } else if (
    (hasFinanceView || hasContractsManage) &&
    (activePath === "/finance" ||
      activePath === "/invoices" ||
      activePath === "/contracts" ||
      activePath.startsWith("/finance/") ||
      activePath.startsWith("/invoices/") ||
      activePath.startsWith("/contracts/"))
  ) {
    effectiveActivePath = billingHref;
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    // Only ever show ONE unified Dashboard nav item (never 2+ Dashboards for multi-role users)
    if (
      item.href === "/dashboard" ||
      item.href === "/sales" ||
      item.href === "/designer"
    ) {
      return item.href === primaryDashboardHref;
    }
    // Avoid duplicating "Design & Web" in sidebar when user already has Operations
    if (item.href === "/websites-seo" && hasJobsRead) return false;
    if (item.cleanerOnly && !isCleanerOnlyNav) return false;
    if (item.designOnly && !isDesigner) return false;
    if (item.salesOnly && !isSales) return false;
    if (item.ownerOrDevOnly && !isOwnerOrDev) return false;
    if (item.hideForManagement && isManagement) return false;
    if (item.hideIfHasAnalytics && hasAnalyticsView) return false;
    if (item.hideIfHasJobs && hasJobsRead) return false;
    if (item.href === "/finance") {
      return hasFinanceView || hasContractsManage;
    }
    return !item.permission || hasPermission(user, item.permission);
  }).map((item) => {
    if (item.href === "/jobs") return { ...item, href: jobBoardHref };
    if (item.href === "/finance") return { ...item, href: billingHref };
    return item;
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

  const sidebarItems = visibleNav.map((item) => ({
    href: item.href,
    label: item.label,
    iconName: item.iconName,
  }));

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-[#f3f8f8] text-slate-900">
      <TimezoneSync />
      <NotificationPoller userId={user.id} />
      <CommandPalette items={sidebarItems} />
      {/* PC & Tablet Collapsible Left Sidebar (md and up) */}
      <CollapsibleSidebar
        items={sidebarItems}
        activePath={effectiveActivePath}
        initialCollapsed={initialCollapsed}
        user={{
          id: user.id,
          name: user.name,
          staffCode: user.staffCode,
          username: user.username,
          groups: user.groups,
        }}
      />

      {/* Mobile Compact Top Bar (below md) — Dynamic Island & Android cutout safe */}
      <header
        style={{
          paddingTop: "env(safe-area-inset-top)",
          paddingLeft: "max(env(safe-area-inset-left), 1rem)",
          paddingRight: "max(env(safe-area-inset-right), 1rem)",
        }}
        className="md:hidden sticky top-0 z-40 bg-[#07222b]/95 backdrop-blur-md text-white border-b border-[#123d4a]"
      >
        <div className="h-14 flex items-center justify-between gap-2">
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
            <PwaInstallButton variant="mobile-topbar" />
            <CommandPaletteButton />
            {topBarShortcuts.map((item) => {
              const Icon = item.icon;
              const active =
                effectiveActivePath === item.href ||
                effectiveActivePath.startsWith(item.href + "/");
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
        </div>
      </header>

      {/* Main Content Area (padded at bottom on mobile so bottom nav never overlaps) */}
      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="w-full px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
          {children}
        </div>
      </main>

      {/* Mobile Clean 5-Tab Instagram-Style Bottom Navigation Bar (below md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
        style={{
          paddingBottom: "max(env(safe-area-inset-bottom), 6px)",
          paddingLeft: "env(safe-area-inset-left)",
          paddingRight: "env(safe-area-inset-right)",
        }}
      >
        <div className="flex items-stretch justify-around max-w-xl mx-auto h-[68px] px-2">
          {bottomNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              effectiveActivePath === item.href ||
              (item.href !== "/" &&
                effectiveActivePath.startsWith(item.href + "/"));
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
