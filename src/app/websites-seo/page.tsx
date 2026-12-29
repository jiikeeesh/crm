import Link from "next/link";
import { asc, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  userGroups,
  users,
  webSeoAttachments,
  webSeoComments,
  webSeoTasks,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { WebSeoAttachments } from "@/components/WebSeoAttachments";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import {
  addWebSeoCommentAction,
  createWebSeoTaskAction,
  deleteWebSeoTaskAction,
  updateWebSeoTaskStatusAction,
} from "@/actions/web-seo";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Briefcase,
  Globe,
  Mail,
  PhoneCall,
  Users,
  Plus,
  Calendar,
  MessageSquare,
  ExternalLink,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  Clock,
  UserCheck,
  Lock,
} from "lucide-react";

const STATUS_META: Record<
  string,
  { label: string; badge: string }
> = {
  TODO: { label: "To Do", badge: "bg-slate-100 text-slate-700" },
  IN_PROGRESS: { label: "In Progress", badge: "bg-sky-100 text-sky-800" },
  REVIEW: { label: "Ready for Review", badge: "bg-amber-100 text-amber-800" },
  COMPLETED: { label: "Completed", badge: "bg-emerald-100 text-emerald-800" },
};

const PRIORITY_META: Record<
  string,
  { label: string; badge: string }
> = {
  LOW: { label: "Low", badge: "bg-slate-100 text-slate-600" },
  MEDIUM: { label: "Medium", badge: "bg-indigo-50 text-indigo-700" },
  HIGH: { label: "High", badge: "bg-amber-100 text-amber-800" },
  URGENT: { label: "Urgent", badge: "bg-rose-100 text-rose-700" },
};

const CATEGORY_META: Record<
  string,
  { label: string; badge: string }
> = {
  WEBSITE: { label: "Website", badge: "bg-blue-50 text-[#0a6c7a]" },
  SEO: { label: "SEO", badge: "bg-emerald-50 text-emerald-700" },
  BOTH: { label: "Website & SEO", badge: "bg-purple-50 text-purple-700" },
};

function isTaskOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === "COMPLETED") return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export default async function WebsitesSeoPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string }>;
}) {
  const user = await requirePagePermission("websites_seo:manage");
  const canDelete = hasPermission(user, "records:delete");
  const canReadJobs = hasPermission(user, "jobs:read");
  const showCalendarInOps =
    hasPermission(user, "calendar:view") &&
    hasPermission(user, "dashboard:management");
  const canViewCalls = hasPermission(user, "ringotel:call_alerts");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");
  const sp = await searchParams;
  const statusFilter = sp.status || "ALL";
  const categoryFilter = sp.category || "ALL";

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [allTasks, allComments, allAttachments, allUsers, allUserGroups] =
    await Promise.all([
      db.select().from(webSeoTasks).orderBy(desc(webSeoTasks.updatedAt)),
      db.select().from(webSeoComments).orderBy(asc(webSeoComments.createdAt)),
      db
        .select()
        .from(webSeoAttachments)
        .orderBy(asc(webSeoAttachments.createdAt)),
      db
        .select({
          id: users.id,
          name: users.name,
          staffCode: users.staffCode,
          isActive: users.isActive,
        })
        .from(users),
      db.select().from(userGroups),
    ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const attachmentsByTask = new Map<string, typeof allAttachments>();
  for (const att of allAttachments) {
    const list = attachmentsByTask.get(att.taskId) || [];
    list.push(att);
    attachmentsByTask.set(att.taskId, list);
  }
  const assignableUserIds = new Set(
    allUserGroups
      .filter((ug) => ug.groupId === "MANAGER" || ug.groupId === "DESIGN")
      .map((ug) => ug.userId)
  );
  const developerUserIds = new Set(
    allUserGroups
      .filter((ug) => ug.groupId === "DEVELOPER")
      .map((ug) => ug.userId)
  );
  const assignableUsers = allUsers.filter(
    (u) =>
      u.isActive && assignableUserIds.has(u.id) && !developerUserIds.has(u.id)
  );
  const commentsByTask = new Map<string, typeof allComments>();
  for (const c of allComments) {
    const list = commentsByTask.get(c.taskId) || [];
    list.push(c);
    commentsByTask.set(c.taskId, list);
  }

  const todoCount = allTasks.filter((t) => t.status === "TODO").length;
  const inProgressCount = allTasks.filter(
    (t) => t.status === "IN_PROGRESS" || t.status === "REVIEW"
  ).length;
  const completedCount = allTasks.filter((t) => t.status === "COMPLETED").length;
  const overdueCount = allTasks.filter((t) =>
    isTaskOverdue(t.dueDate, t.status)
  ).length;

  const filteredTasks = allTasks.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (categoryFilter !== "ALL" && t.category !== categoryFilter) return false;
    return true;
  });

  const buildFilterHref = (nextStatus: string, nextCategory: string) => {
    const params = new URLSearchParams();
    if (nextStatus !== "ALL") params.set("status", nextStatus);
    if (nextCategory !== "ALL") params.set("category", nextCategory);
    const qs = params.toString();
    return qs ? `/websites-seo?${qs}` : "/websites-seo";
  };

  return (
    <AppShell user={user} activePath={canReadJobs ? "/jobs" : "/websites-seo"}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              Design &amp; Web
            </h1>
            <p className="text-sm text-slate-500">
              Send website updates, design, and SEO tasks with due dates, track
              progress, and post follow-up comments inside each task.
            </p>
          </div>
          {canReadJobs && (
            <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5 self-start sm:self-center">
              <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              {hasPermission(user, "leads:read") && (
                <Link
                  href="/leads"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  Leads
                </Link>
              )}
              <Link
                href="/jobs"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
              >
                <Briefcase className="w-4 h-4" />
                Jobs
              </Link>
              {showCalendarInOps && (
                <Link
                  href="/calendar"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Calendar className="w-4 h-4" />
                  Calendar
                </Link>
              )}
              {canViewCalls && (
                <Link
                  href="/calls"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <PhoneCall className="w-4 h-4" />
                  Calls
                </Link>
              )}
              <Link
                href="/websites-seo"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
              >
                <Globe className="w-4 h-4" />
                Design
              </Link>
              {canUseStaffMail && (
                <Link
                  href="/jobs?tab=staff-mail"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" />
                  Mail
                </Link>
              )}
              </div>
            </div>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">To Do</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {todoCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              In Progress / Review
            </div>
            <div className="text-2xl font-bold text-[#0a6c7a] mt-1">
              {inProgressCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Overdue</div>
            <div
              className={`text-2xl font-bold mt-1 ${
                overdueCount > 0 ? "text-rose-600" : "text-slate-900"
              }`}
            >
              {overdueCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Completed</div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">
              {completedCount}
            </div>
          </div>
        </div>

        {/* Send New Website / SEO Job Form */}
        <details
          className="bg-white border border-slate-200 rounded-2xl shadow-xs"
          open={allTasks.length === 0}
        >
          <summary className="px-5 py-4 cursor-pointer flex items-center gap-2 text-sm font-bold text-slate-900 select-none">
            <Plus className="w-4 h-4 text-[#0a6c7a]" />
            Send New Website / SEO Task
          </summary>
          <form
            action={createWebSeoTaskAction}
            className="p-5 pt-2 border-t border-slate-100 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Task Title *
                </label>
                <input
                  name="title"
                  required
                  placeholder="e.g. Update Sydney End of Lease SEO keywords & hero banner"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Category
                </label>
                <select
                  name="category"
                  defaultValue="WEBSITE"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="WEBSITE">Website</option>
                  <option value="SEO">SEO</option>
                  <option value="BOTH">Website &amp; SEO</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Priority
                </label>
                <select
                  name="priority"
                  defaultValue="MEDIUM"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Website / Page URL (optional)
                </label>
                <input
                  name="pageUrl"
                  placeholder="https://squeakykleaners.com.au/..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Assign To (Manager / Design)
                </label>
                <select
                  name="assignedToId"
                  defaultValue=""
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  <option value="">Unassigned</option>
                  {assignableUsers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.staffCode ? `(${m.staffCode})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Due Date
                </label>
                <ModernDatePicker
                  name="dueDate"
                  mode="date"
                  placeholder="Select due date"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                What needs to be done *
              </label>
              <textarea
                name="description"
                required
                rows={3}
                placeholder="Describe exact website changes, SEO keywords, pages to edit, or links to check..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Send Website / SEO Job
              </button>
            </div>
          </form>
        </details>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "TODO", "IN_PROGRESS", "REVIEW", "COMPLETED"].map((st) => {
              const active = statusFilter === st;
              const label = st === "ALL" ? "All Statuses" : STATUS_META[st].label;
              return (
                <Link
                  key={st}
                  href={buildFilterHref(st, categoryFilter)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    active
                      ? "bg-[#07222b] text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {["ALL", "WEBSITE", "SEO", "BOTH"].map((cat) => {
              const active = categoryFilter === cat;
              const label =
                cat === "ALL" ? "All Categories" : CATEGORY_META[cat].label;
              return (
                <Link
                  key={cat}
                  href={buildFilterHref(statusFilter, cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    active
                      ? "bg-[#0a6c7a] text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Task Cards */}
        {filteredTasks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            No Website or SEO tasks match this filter yet. Create one above to
            get started.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredTasks.map((task) => {
              const taskComments = commentsByTask.get(task.id) || [];
              const overdue = isTaskOverdue(task.dueDate, task.status);
              const statusInfo = STATUS_META[task.status] || STATUS_META.TODO;
              const priorityInfo =
                PRIORITY_META[task.priority] || PRIORITY_META.MEDIUM;
              const catInfo =
                CATEGORY_META[task.category] || CATEGORY_META.WEBSITE;

              return (
                <div
                  key={task.id}
                  className={`bg-white border rounded-2xl shadow-xs overflow-hidden ${
                    overdue ? "border-rose-300" : "border-slate-200"
                  }`}
                >
                  {/* Card Header */}
                  <div className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-indigo-50 px-2 py-0.5 rounded">
                            {task.id}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${catInfo.badge}`}
                          >
                            {catInfo.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${priorityInfo.badge}`}
                          >
                            {priorityInfo.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusInfo.badge}`}
                          >
                            {statusInfo.label}
                          </span>
                          {overdue && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                              <AlertTriangle className="w-3 h-3" />
                              Overdue
                            </span>
                          )}
                        </div>

                        <h2 className="text-base font-bold text-slate-900">
                          {task.title}
                        </h2>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          <span>
                            Sent by{" "}
                            <strong className="text-slate-700">
                              {userMap.get(task.createdById) || "Staff"}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5 text-[#0a6c7a]" />
                            Assigned:{" "}
                            <strong className="text-slate-800">
                              {task.assignedToId
                                ? userMap.get(task.assignedToId) || "Manager"
                                : "Unassigned"}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {formatDateTime(task.createdAt)}
                          </span>
                          {task.dueDate && (
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                overdue ? "text-rose-600" : "text-slate-700"
                              }`}
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              Due: {task.dueDate}
                            </span>
                          )}
                          {task.pageUrl &&
                            /^https?:\/\//i.test(task.pageUrl) && (
                              <a
                                href={task.pageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#0a6c7a] hover:underline font-medium break-all"
                              >
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                {task.pageUrl}
                              </a>
                            )}
                        </div>
                      </div>

                      {canDelete && (
                        <ConfirmDeleteFormButton
                          action={deleteWebSeoTaskAction}
                          hiddenFields={{ taskId: task.id }}
                          title={`Delete Task ${task.id}?`}
                          description={`Permanently delete "${task.title}" along with all its comments and uploaded attachments?`}
                          confirmLabel="Delete Task"
                          buttonTitle="Delete task"
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </ConfirmDeleteFormButton>
                      )}
                    </div>

                    {/* What Needs to Be Done */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {task.description}
                    </div>

                    {/* Attachments & Photos (R2, max 1 MB, locked on Completed) */}
                    <WebSeoAttachments
                      taskId={task.id}
                      isCompleted={task.status === "COMPLETED"}
                      attachments={(attachmentsByTask.get(task.id) || []).map(
                        (a) => ({
                          id: a.id,
                          fileName: a.fileName,
                          contentType: a.contentType,
                          sizeBytes: a.sizeBytes,
                          uploaderName: userMap.get(a.uploadedById) || "Staff",
                          createdAt: a.createdAt,
                        })
                      )}
                    />

                    {/* Status & Due Date Controls (locked once Completed) */}
                    {task.status === "COMPLETED" ? (
                      <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                        <Lock className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        <span>
                          Completed &amp; Locked — No further changes or
                          comments can be posted. Open a new Website &amp; SEO
                          job above if more work is needed.
                        </span>
                      </div>
                    ) : (
                      <form
                        action={updateWebSeoTaskStatusAction}
                        className="flex flex-wrap items-center gap-2.5 pt-1"
                      >
                        <input type="hidden" name="taskId" value={task.id} />
                        <select
                          name="status"
                          defaultValue={task.status}
                          className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="TODO">Status: To Do</option>
                          <option value="IN_PROGRESS">
                            Status: In Progress
                          </option>
                          <option value="REVIEW">
                            Status: Ready for Review
                          </option>
                          <option value="COMPLETED">Status: Completed</option>
                        </select>
                        <select
                          name="assignedToId"
                          defaultValue={task.assignedToId || ""}
                          title="Assigned Person (Manager / Design)"
                          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">Assigned: Unassigned</option>
                          {assignableUsers.map((m) => (
                            <option key={m.id} value={m.id}>
                              Assigned: {m.name}
                            </option>
                          ))}
                        </select>
                        <div className="min-w-[175px]">
                          <ModernDatePicker
                            name="dueDate"
                            mode="date"
                            defaultValue={task.dueDate || ""}
                            placeholder="Due date"
                            className="py-1.5 text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Update Status
                        </button>
                      </form>
                    )}
                  </div>

                  {/* Follow-Up Comments Thread */}
                  <div className="bg-slate-50/80 border-t border-slate-200 p-4 sm:p-5 space-y-3">
                    <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#0a6c7a]" />
                      Follow-Up Comments ({taskComments.length})
                    </div>

                    {taskComments.length > 0 && (
                      <div className="space-y-2">
                        {taskComments.map((c) => (
                          <div
                            key={c.id}
                            className="p-3 rounded-xl bg-white border border-slate-200 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {userMap.get(c.authorId) || "Staff"}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {formatDateTime(c.createdAt)}
                              </span>
                            </div>
                            <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                              {c.comment}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {task.status !== "COMPLETED" && (
                      <form
                        action={addWebSeoCommentAction}
                        className="flex flex-col sm:flex-row gap-2"
                      >
                        <input type="hidden" name="taskId" value={task.id} />
                        <input
                          name="comment"
                          required
                          placeholder="Add a follow-up comment, progress update, or link..."
                          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl cursor-pointer shrink-0"
                        >
                          Post Comment
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
