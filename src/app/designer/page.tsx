import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  users,
  webSeoAttachments,
  webSeoComments,
  webSeoTasks,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { SydneyClockPill } from "@/components/SydneyClockPill";
import { TimeGreeting } from "@/components/TimeGreeting";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Layers,
  MessageSquare,
  Paperclip,
  AlertTriangle,
  ArrowRight,
  Search,
  Sparkles,
} from "lucide-react";

const WP_ADMIN_URL =
  "https://hpanel.hostinger.com/redirect/squeakykleaners.com.au?l=wpAdmin&source=website_list&directory=&isManagedUser=0&domain=squeakykleaners.com.au";
const LIVE_SITE_URL = "https://squeakykleaners.com.au/";
const GOOGLE_SEARCH_CONSOLE_URL = "https://search.google.com/search-console";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  TODO: {
    label: "To Do",
    cls: "bg-slate-100 text-slate-700 border-slate-200",
  },
  IN_PROGRESS: {
    label: "In Progress",
    cls: "bg-indigo-50 text-[#0a6c7a] border-indigo-200",
  },
  REVIEW: {
    label: "Ready for Review",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  COMPLETED: {
    label: "Completed",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-600",
  MEDIUM: "bg-sky-50 text-sky-700",
  HIGH: "bg-amber-100 text-amber-800",
  URGENT: "bg-rose-100 text-rose-700",
};

function isDueOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === "COMPLETED") return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export default async function DesignerDashboardPage() {
  const user = await requirePagePermission("websites_seo:manage");
  if (!user.groups.includes("DESIGN")) {
    redirect("/dashboard");
  }
  const canAccessSearchConsole =
    hasPermission(user, "seo:hub") ||
    hasPermission(user, "seo:search_console");
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [allTasks, allComments, allAttachments, allUsers] = await Promise.all([
    db.select().from(webSeoTasks).orderBy(desc(webSeoTasks.updatedAt)),
    db.select({ taskId: webSeoComments.taskId }).from(webSeoComments),
    db.select({ taskId: webSeoAttachments.taskId }).from(webSeoAttachments),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const commentCountMap = new Map<string, number>();
  for (const c of allComments) {
    commentCountMap.set(c.taskId, (commentCountMap.get(c.taskId) || 0) + 1);
  }
  const attachmentCountMap = new Map<string, number>();
  for (const a of allAttachments) {
    attachmentCountMap.set(a.taskId, (attachmentCountMap.get(a.taskId) || 0) + 1);
  }

  const myTasks = allTasks.filter((t) => t.assignedToId === user.id);
  const myActiveTasks = myTasks.filter((t) => t.status !== "COMPLETED");
  const myCompletedTasks = myTasks.filter((t) => t.status === "COMPLETED");
  const unassignedOpenTasks = allTasks.filter(
    (t) => !t.assignedToId && t.status !== "COMPLETED"
  );

  const inProgressCount = myActiveTasks.filter(
    (t) => t.status === "IN_PROGRESS"
  ).length;
  const reviewCount = myActiveTasks.filter((t) => t.status === "REVIEW").length;
  const overdueCount = myActiveTasks.filter((t) =>
    isDueOverdue(t.dueDate, t.status)
  ).length;

  return (
    <AppShell user={user} activePath="/designer">
      <div className="space-y-6">
        {/* Branded Logo-Themed Designer Hero */}
        <div className="rounded-2xl overflow-hidden bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a6c7a] text-white border border-[#124857] shadow-sm">
          <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#f5b841]" />
          <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Squeaky Kleaners"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain shrink-0 bg-[#07222b]/40 p-1"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b841]/15 border border-[#f5b841]/40 text-[#f5b841] text-[11px] font-bold uppercase tracking-wide">
                    <Sparkles className="w-3 h-3" />
                    Design &amp; Website Workspace
                  </span>
                  <SydneyClockPill variant="dark" />
                </div>
                <TimeGreeting userName={user.name} showLocalTime />
                <p className="text-xs sm:text-sm text-[#cdeaf0]/85 mt-0.5">
                  Track your assigned Website &amp; SEO tasks and launch the
                  Squeaky Kleaners WordPress Admin panel.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={WP_ADMIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#f5b841] hover:bg-[#e8a828] text-[#07222b] text-xs sm:text-sm font-extrabold shadow-sm transition"
              >
                <Globe className="w-4 h-4" />
                Open WordPress Admin
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {canAccessSearchConsole && (
                <a
                  href={GOOGLE_SEARCH_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition"
                >
                  <Search className="w-3.5 h-3.5 text-[#f5b841]" />
                  Google Search Console
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <a
                href={LIVE_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition"
              >
                Live Site
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Google Search Console SEO Access Card */}
        {canAccessSearchConsole && (
          <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="p-2.5 rounded-xl bg-[#07222b] text-[#f5b841] shrink-0">
                <Search className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Google Search Console (SEO &amp; Indexing)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Monitor search performance, submit sitemaps, inspect URLs, and
                  track Google indexing for{" "}
                  <strong>squeakykleaners.com.au</strong>.
                </p>
              </div>
            </div>
            <a
              href={GOOGLE_SEARCH_CONSOLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0 transition"
            >
              Open Search Console
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* 4 Live Task KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                My Active Tasks
              </span>
              <span className="p-2 rounded-xl bg-indigo-50 text-[#0a6c7a]">
                <Layers className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2.5">
              {myActiveTasks.length}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {myCompletedTasks.length} completed total
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                In Progress
              </span>
              <span className="p-2 rounded-xl bg-sky-50 text-sky-700">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#0a6c7a] mt-2.5">
              {inProgressCount}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Currently being worked on
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Ready for Review
              </span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-700">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-amber-700 mt-2.5">
              {reviewCount}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Awaiting Admin/Manager review
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Overdue
              </span>
              <span className="p-2 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-rose-700 mt-2.5">
              {overdueCount}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Past scheduled due date
            </div>
          </div>
        </div>

        {/* Dedicated SEO Hub Quick-Access Card (gated by seo:search_console) */}
        {canAccessSearchConsole && (
          <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 crm-card-lift">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="p-2.5 rounded-xl bg-[#0a6c7a] text-[#f5b841] shrink-0">
                <Search className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  SEO &amp; Google Search Console Workspace
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  View live Google Search clicks, impressions, striking-distance
                  keyword suggestions, SERP snippet tester, and local Sydney SEO
                  checklist.
                </p>
              </div>
            </div>
            <Link
              href="/seo"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold shrink-0 transition"
            >
              Open SEO Section
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Main Website WP Panel Quick-Access Card */}
        <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="p-2.5 rounded-xl bg-[#07222b] text-[#f5b841] shrink-0">
              <Globe className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Main Website WordPress Admin Panel (Hostinger)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Direct Hostinger hPanel redirect to the{" "}
                <strong>squeakykleaners.com.au</strong> WordPress dashboard for
                page edits, SEO updates, and design deployments.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={WP_ADMIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold transition"
            >
              Launch WP Panel
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <Link
              href="/websites-seo"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition"
            >
              Manage All Tasks
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* My Assigned Tasks */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              My Assigned Tasks ({myActiveTasks.length})
            </h2>
            <Link
              href="/websites-seo"
              className="text-xs font-semibold text-[#0a6c7a] hover:underline inline-flex items-center gap-1"
            >
              Open Full Task Board
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {myActiveTasks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              You have no active Website &amp; SEO tasks assigned right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myActiveTasks.map((task) => {
                const statusBadge =
                  STATUS_BADGE[task.status] || STATUS_BADGE.TODO;
                const overdue = isDueOverdue(task.dueDate, task.status);
                const commentsCount = commentCountMap.get(task.id) || 0;
                const attachCount = attachmentCountMap.get(task.id) || 0;
                return (
                  <div
                    key={task.id}
                    className="p-4 sm:p-5 hover:bg-slate-50/70 transition space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-indigo-50 px-2 py-0.5 rounded">
                            {task.id}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {task.category}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              PRIORITY_BADGE[task.priority] ||
                              PRIORITY_BADGE.MEDIUM
                            }`}
                          >
                            {task.priority}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">
                          {task.title}
                        </h3>
                      </div>

                      <Link
                        href="/websites-seo"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold shrink-0 transition"
                      >
                        Open Task
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">
                      {task.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        Sent by{" "}
                        <strong className="text-slate-700">
                          {userMap.get(task.createdById) || task.createdById}
                        </strong>
                      </span>
                      {task.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            overdue ? "text-rose-700" : "text-slate-600"
                          }`}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Due: {task.dueDate}
                          {overdue ? " (Overdue)" : ""}
                        </span>
                      )}
                      {task.pageUrl && (
                        <a
                          href={task.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0a6c7a] hover:underline font-medium"
                        >
                          Target Page
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3.5 h-3.5" />
                        {commentsCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Paperclip className="w-3.5 h-3.5" />
                        {attachCount}
                      </span>
                      <span className="text-slate-400">
                        Updated {formatDateTime(task.updatedAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Unassigned Open Website & SEO Tasks */}
        {unassignedOpenTasks.length > 0 && (
          <div className="bg-white border border-amber-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-amber-950">
                Unassigned Open Website &amp; SEO Tasks (
                {unassignedOpenTasks.length})
              </h2>
              <Link
                href="/websites-seo"
                className="text-xs font-semibold text-amber-900 hover:underline"
              >
                View in Board →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {unassignedOpenTasks.slice(0, 6).map((task) => (
                <div
                  key={task.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                        {task.id}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {task.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {task.category} &bull; {task.priority}
                      {task.dueDate ? ` • Due ${task.dueDate}` : ""}
                    </div>
                  </div>
                  <Link
                    href="/websites-seo"
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                  >
                    Review →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recently Completed Tasks */}
        {myCompletedTasks.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
              Recently Completed ({myCompletedTasks.length})
            </div>
            <div className="divide-y divide-slate-100">
              {myCompletedTasks.slice(0, 5).map((task) => (
                <div
                  key={task.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-mono font-bold text-slate-500">
                      {task.id}
                    </span>
                    <span className="font-medium text-slate-800 truncate">
                      {task.title}
                    </span>
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {formatDateTime(task.updatedAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
