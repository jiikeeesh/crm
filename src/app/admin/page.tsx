import Link from "next/link";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { desc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  commissionRules,
  deletionRequests,
  groupPermissions,
  groups,
  integrationSettings,
  jobPhotos,
  jobs,
  leads,
  notifications,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { ROLE_PERMANENT_DASHBOARD, hasPermission, type GroupId } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { AdminR2PhotosManager } from "@/components/AdminR2PhotosManager";
import { CreateStaffForm } from "@/components/CreateStaffForm";
import { DeveloperRolesManager } from "@/components/DeveloperRolesManager";
import { StaffDirectoryTable } from "@/components/StaffDirectoryTable";
import { RingotelConnectCard } from "@/components/RingotelConnectCard";
import { getRingotelConfig } from "@/lib/ringotel";
import {
  createServiceTypeAction,
  toggleServiceTypeActiveAction,
  updateCommissionRulesAction,
} from "@/actions/admin";
import { updateIntegrationsAction } from "@/actions/integrations";
import { reviewDeletionRequestAction } from "@/actions/deletions";
import {
  clearAllNotificationsAction,
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  runRemindersNowAction,
} from "@/actions/notifications";
import { getDateTimeFormatter } from "@/lib/timezone";
import { SERVICE_CATEGORIES } from "@/lib/services";
import { checkStripeHealth } from "@/lib/stripe-checkout";
import {
  Bell,
  Check,
  CheckCheck,
  Image as ImageIcon,
  RefreshCw,
  Shield,
  Sparkles,
  Award,
  Trash2,
  Users,
  Plug,
  X,
} from "lucide-react";

type AdminTab =
  | "staff"
  | "services"
  | "commissions"
  | "integrations"
  | "photos"
  | "requests"
  | "alerts";

const NOTIF_STATUS_BADGE: Record<string, string> = {
  SENT: "bg-emerald-100 text-emerald-800 border-emerald-200",
  QUEUED: "bg-amber-100 text-amber-800 border-amber-200",
  READ: "bg-slate-100 text-slate-600 border-slate-200",
  FAILED: "bg-rose-100 text-rose-800 border-rose-200",
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string }>;
}) {
  const user = await requirePagePermission("admin:manage");
  const sp = await searchParams;
  const savedNotice = sp.saved;
  const activeTab: AdminTab =
    sp.tab === "services" ||
    sp.tab === "commissions" ||
    sp.tab === "integrations" ||
    sp.tab === "photos" ||
    sp.tab === "requests" ||
    sp.tab === "alerts"
      ? sp.tab
      : "staff";

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [
    rawUsers,
    rawGroups,
    allUserGroups,
    allGroupPerms,
    allServiceTypes,
    ruleRows,
    pendingDeleteReqs,
    integrationRows,
    myNotifications,
    allJobPhotos,
    allJobsForPhotos,
    allLeadsForPhotos,
  ] = await Promise.all([
    db.select().from(users),
    db.select().from(groups),
    db.select().from(userGroups),
    db.select().from(groupPermissions),
    db.select().from(serviceTypes),
    db.select().from(commissionRules),
    db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.status, "PENDING"))
      .orderBy(desc(deletionRequests.createdAt)),
    db.select().from(integrationSettings),
    db
      .select()
      .from(notifications)
      .where(
        or(
          eq(notifications.recipientUserId, user.id),
          eq(notifications.recipientContact, user.email)
        )
      )
      .orderBy(desc(notifications.createdAt))
      .limit(60),
    db.select().from(jobPhotos).orderBy(desc(jobPhotos.createdAt)),
    db
      .select({
        id: jobs.id,
        leadId: jobs.leadId,
        serviceType: jobs.serviceType,
        serviceAddress: jobs.serviceAddress,
      })
      .from(jobs),
    db
      .select({
        id: leads.id,
        customerName: leads.customerName,
      })
      .from(leads),
  ]);

  const unreadAlertsCount = myNotifications.filter(
    (n) => n.status !== "READ"
  ).length;

  const integrationCfg = integrationRows[0] || {
    messagingProvider: "NONE",
    messagingFrom: "",
    messagingWebhookUrl: "",
    notifyCustomerBooking: true,
    notifyCleanerDispatch: true,
    paymentProvider: "SQUARE",
    paymentProviderApproved: true,
    paymentLinkBaseUrl: "",
    payIdIdentifier: "",
  };

  const userNameMap = new Map(rawUsers.map((u) => [u.id, u.name]));

  const activeRule = ruleRows[0] || {
    name: "Standard Shared-Shift Commission Split",
    ownerSharePct: 30,
    converterSharePct: 50,
    assistantSharePct: 20,
    requireFinalPayment: true,
    isApproved: true,
  };

  const userGroupMap = new Map<string, string[]>();
  for (const ug of allUserGroups) {
    const arr = userGroupMap.get(ug.userId) || [];
    arr.push(ug.groupId);
    userGroupMap.set(ug.userId, arr);
  }

  // Hidden DEVELOPER role and accounts are visible ONLY to other DEVELOPERs
  const isDeveloper = user.groups.includes("DEVELOPER");
  const allGroups = isDeveloper
    ? rawGroups
    : rawGroups.filter((g) => g.id !== "DEVELOPER");
  const allUsers = isDeveloper
    ? rawUsers
    : rawUsers.filter(
        (u) => !(userGroupMap.get(u.id) || []).includes("DEVELOPER")
      );

  const groupPermMap = new Map<string, string[]>();
  for (const gp of allGroupPerms) {
    const arr = groupPermMap.get(gp.groupId) || [];
    arr.push(gp.permission);
    groupPermMap.set(gp.groupId, arr);
  }

  const stripeHealth =
    activeTab === "integrations" ? await checkStripeHealth() : null;
  const stripeIntegrationDone = Boolean(
    stripeHealth?.ok &&
      integrationCfg.paymentProvider !== "NONE" &&
      integrationCfg.paymentProviderApproved
  );

  // List live objects directly from Cloudflare R2 (includes orphaned files from deleted jobs)
  let r2LiveObjects: { key: string; size: number; uploaded: string }[] = [];
  try {
    const { env } = await getCloudflareContext({ async: true });
    if (env?.PHOTOS) {
      const listed = await env.PHOTOS.list({ limit: 500 });
      r2LiveObjects = (listed.objects || []).map((o) => ({
        key: o.key,
        size: o.size || 0,
        uploaded: o.uploaded
          ? new Date(o.uploaded).toISOString()
          : new Date().toISOString(),
      }));
    }
  } catch {
    // Fallback to D1 rows only if R2 list unavailable
  }

  const totalR2FileCount = Math.max(r2LiveObjects.length, allJobPhotos.length);

  const tabs: {
    id: AdminTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "staff", label: "Staff", count: allUsers.length, icon: Users },
    {
      id: "services",
      label: "Services",
      count: allServiceTypes.length,
      icon: Sparkles,
    },
    { id: "commissions", label: "Commissions", icon: Award },
    { id: "integrations", label: "Integrations", icon: Plug },
    {
      id: "photos",
      label: "R2 Photos",
      count: totalR2FileCount || undefined,
      icon: ImageIcon,
    },
    {
      id: "requests",
      label: "Approvals & Roles",
      count: pendingDeleteReqs.length || undefined,
      icon: Shield,
    },
    {
      id: "alerts",
      label: "Alerts",
      count: unreadAlertsCount || undefined,
      icon: Bell,
    },
  ];

  return (
    <AppShell user={user} activePath="/admin">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Settings</h1>
          <p className="text-sm text-slate-500">
            Simple owner-only controls for staff accounts, services, commission
            rules, and deletion approvals.
          </p>
        </div>

        {savedNotice && (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {savedNotice === "roles"
              ? "Staff role groups saved successfully. (If the user is currently logged in, they should sign out and back in for new role routes to take effect.)"
              : "Staff account details saved successfully."}
          </div>
        )}

        {/* Unified Pill Tab Bar (scrolls cleanly on iPad & mobile without wrapping) */}
        <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5">
          <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <Link
                  key={t.id}
                  href={`/admin?tab=${t.id}`}
                  prefetch={true}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                    active
                      ? "bg-[#0a6c7a] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                  {t.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        active
                          ? "bg-white/20 text-white"
                          : (t.id === "requests" &&
                                pendingDeleteReqs.length > 0) ||
                              (t.id === "alerts" && unreadAlertsCount > 0)
                            ? "bg-rose-100 text-rose-700"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {t.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
        {activeTab === "staff" && (
          <div className="space-y-4">
            <CreateStaffForm isDeveloper={isDeveloper} />

            <StaffDirectoryTable
              users={allUsers.map((u) => ({
                id: u.id,
                staffCode: u.staffCode,
                username: u.username,
                name: u.name,
                email: u.email,
                phone: u.phone,
                shift: u.shift,
                commissionRate: u.commissionRate,
                isActive: u.isActive,
                mustChangePassword: u.mustChangePassword,
                groups: userGroupMap.get(u.id) || [],
              }))}
              roles={allGroups.map((g) => ({ id: g.id, name: g.name }))}
              currentUserId={user.id}
              canSendRoleAgreement={
                (user.groups.includes("OWNER") ||
                  user.groups.includes("DEVELOPER")) &&
                user.permissions.includes("contracts:remote_nepal")
              }
            />
          </div>
        )}

        {/* TAB 2: SERVICE TYPES */}
        {activeTab === "services" && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                Add Service Type
              </div>
              <form
                action={createServiceTypeAction}
                className="grid grid-cols-1 md:grid-cols-12 gap-3"
              >
                <select
                  name="category"
                  defaultValue="End of Lease & Residential"
                  className="md:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                >
                  {SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  name="name"
                  required
                  placeholder="Service Name (e.g. Solar Panel Cleaning)"
                  className="md:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
                <input
                  name="description"
                  placeholder="Short description (optional)"
                  className="md:col-span-4 px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
                <button
                  type="submit"
                  className="md:col-span-2 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Add Service
                </button>
              </form>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {allServiceTypes.map((st) => (
                <div key={st.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#0a6c7a]">
                      {st.id}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                      {st.category}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {st.name}
                  </div>
                  {st.description && (
                    <p className="text-xs text-slate-500">{st.description}</p>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        st.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {st.isActive ? "Active" : "Inactive"}
                    </span>
                    <form action={toggleServiceTypeActiveAction}>
                      <input
                        type="hidden"
                        name="serviceTypeId"
                        value={st.id}
                      />
                      <button
                        type="submit"
                        className="text-xs font-semibold text-slate-700 underline cursor-pointer"
                      >
                        {st.isActive ? "Deactivate" : "Reactivate"}
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Service & Section</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allServiceTypes.map((st) => (
                    <tr key={st.id}>
                      <td className="px-4 py-3 font-mono text-xs text-[#0a6c7a]">
                        {st.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {st.name}
                        </div>
                        <div className="text-[11px] text-[#0a6c7a] font-semibold">
                          {st.category}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {st.description || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            st.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {st.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <form action={toggleServiceTypeActiveAction}>
                          <input
                            type="hidden"
                            name="serviceTypeId"
                            value={st.id}
                          />
                          <button
                            type="submit"
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                          >
                            {st.isActive ? "Deactivate" : "Reactivate"}
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: COMMISSION RULES */}
        {activeTab === "commissions" && (
          <form
            action={updateCommissionRulesAction}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  Approved Commission Split Rules
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Splits sales commission across Lead Owner, Converted By, and
                  Assisted By (must total 100%).
                </p>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  activeRule.isApproved
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {activeRule.isApproved ? "Approved & Active" : "Pending"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Rule Name
                </label>
                <input
                  name="name"
                  defaultValue={activeRule.name}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Lead Owner (%)
                </label>
                <input
                  name="ownerSharePct"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  defaultValue={activeRule.ownerSharePct}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Converted By (%)
                </label>
                <input
                  name="converterSharePct"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  defaultValue={activeRule.converterSharePct}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Assisted By (%)
                </label>
                <input
                  name="assistantSharePct"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  defaultValue={activeRule.assistantSharePct}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="requireFinalPayment"
                    defaultChecked={activeRule.requireFinalPayment}
                  />
                  Lock payout until Final Payment Checked / Fully Paid
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="isApproved"
                    defaultChecked={activeRule.isApproved}
                  />
                  Rules Approved
                </label>
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Save & Approve Rules
              </button>
            </div>
          </form>
        )}

        {/* TAB 4: INTEGRATIONS (RINGOTEL + SMS / WHATSAPP + PAYMENT PROVIDERS) */}
        {activeTab === "integrations" && (
          <div className="space-y-5">
            {hasPermission(user, "ringotel:access") && (
              <RingotelConnectCard {...getRingotelConfig()} />
            )}

            <form
              action={updateIntegrationsAction}
              className="space-y-5"
            >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* SMS / WhatsApp Integration */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    SMS & WhatsApp Integration
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Automatically sends customer booking confirmations, payment
                    links, and cleaner job offers when a provider is configured.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Messaging Provider
                    </label>
                    <select
                      name="messagingProvider"
                      defaultValue={integrationCfg.messagingProvider}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="NONE">None (In-App Alerts Only)</option>
                      <option value="TWILIO">Twilio (SMS + WhatsApp)</option>
                      <option value="WHATSAPP_CLOUD">
                        Meta WhatsApp Cloud API
                      </option>
                      <option value="WEBHOOK">
                        Automation Webhook (Zapier / Make / n8n)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Sender Phone Number or Meta Phone Number ID
                    </label>
                    <input
                      name="messagingFrom"
                      defaultValue={integrationCfg.messagingFrom || ""}
                      placeholder="+61400000000 or Meta Phone ID"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Webhook URL (if using Zapier / Make / n8n)
                    </label>
                    <input
                      name="messagingWebhookUrl"
                      type="url"
                      defaultValue={integrationCfg.messagingWebhookUrl || ""}
                      placeholder="https://hook.make.com/..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>

                  <div className="space-y-2 pt-1 text-xs font-medium text-slate-700">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="notifyCustomerBooking"
                        defaultChecked={integrationCfg.notifyCustomerBooking}
                      />
                      Notify customers automatically on booking confirmation
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="notifyCleanerDispatch"
                        defaultChecked={integrationCfg.notifyCleanerDispatch}
                      />
                      Notify cleaners automatically when offered a job
                    </label>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                    <div className="font-semibold text-slate-800">
                      Cloudflare Secret Status
                    </div>
                    <div>
                      Twilio Secrets:{" "}
                      <strong>
                        {process.env.TWILIO_ACCOUNT_SID &&
                        process.env.TWILIO_AUTH_TOKEN
                          ? "Connected"
                          : "Not set (add TWILIO_ACCOUNT_SID & TWILIO_AUTH_TOKEN)"}
                      </strong>
                    </div>
                    <div>
                      WhatsApp Cloud Token:{" "}
                      <strong>
                        {process.env.WHATSAPP_ACCESS_TOKEN
                          ? "Connected"
                          : "Not set (add WHATSAPP_ACCESS_TOKEN)"}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Payment Provider Integration */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Payment Provider &amp; Payment Links
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enables generating 30-minute Square QR codes &amp; payment
                      links on Leads, Jobs, and Cleaner Portal with automatic
                      verification.
                    </p>
                  </div>
                  {stripeIntegrationDone ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <Check className="w-3.5 h-3.5" />
                      Integration Done
                      {stripeHealth?.mode === "TEST"
                        ? " (Sandbox)"
                        : " (Production)"}
                    </span>
                  ) : integrationCfg.paymentProvider === "NONE" ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      Disabled
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                      Needs Verification
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Approved Payment Provider
                    </label>
                    <select
                      name="paymentProvider"
                      defaultValue={
                        integrationCfg.paymentProvider === "NONE"
                          ? "NONE"
                          : "SQUARE"
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="SQUARE">Square (Official Payment Method)</option>
                      <option value="NONE">Disabled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Square Payment Link Base URL (optional fallback)
                    </label>
                    <input
                      name="paymentLinkBaseUrl"
                      type="url"
                      defaultValue={integrationCfg.paymentLinkBaseUrl || ""}
                      placeholder="https://square.link/u/..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      name="paymentProviderApproved"
                      defaultChecked={integrationCfg.paymentProviderApproved}
                    />
                    Square Approved (enable Square payment links on Leads &amp; Jobs)
                  </label>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                    <div className="font-semibold text-slate-800">
                      Square &amp; Webhook Status
                    </div>
                    <div>
                      Square Live Connection:{" "}
                      <strong
                        className={
                          stripeHealth?.ok
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }
                      >
                        {stripeHealth?.ok
                          ? `Integration Done — ${stripeHealth.message}`
                          : stripeHealth?.message || "Not checked"}
                      </strong>
                    </div>
                    <div>
                      Application ID &amp; Location:{" "}
                      <strong>
                        {stripeHealth?.hasPublishableKey &&
                        process.env.SQUARE_LOCATION_ID
                          ? `Connected (${process.env.SQUARE_LOCATION_ID})`
                          : "Not set (add SQUARE_APPLICATION_ID & SQUARE_LOCATION_ID)"}
                      </strong>
                    </div>
                    <div>
                      Square Webhook Signature:{" "}
                      <strong>
                        {process.env.SQUARE_WEBHOOK_SIGNATURE_KEY
                          ? "Connected (HMAC-SHA256 verified)"
                          : "Optional (live 5-sec Square polling active)"}
                      </strong>
                    </div>
                    <div>
                      Transaction Webhook Endpoint:{" "}
                      <code className="text-[#0a6c7a]">
                        POST /api/webhooks/payments
                      </code>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer"
              >
                Save Integration Settings
              </button>
            </div>
            </form>
          </div>
        )}

        {/* TAB 5: DELETION APPROVALS & ROLE PERMISSIONS */}
        {activeTab === "requests" && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Trash2 className="w-4 h-4 text-rose-600" />
                Pending Deletion Requests ({pendingDeleteReqs.length})
              </div>
              {pendingDeleteReqs.length === 0 ? (
                <p className="text-sm text-slate-400">
                  No pending deletion requests right now.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {pendingDeleteReqs.map((req) => (
                    <div
                      key={req.id}
                      className="bg-rose-50/60 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          <span className="font-mono text-rose-700 mr-2">
                            {req.id}
                          </span>
                          [{req.entityType}] {req.entityLabel}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          Requested by{" "}
                          <strong>
                            {userNameMap.get(req.requestedById) ||
                              req.requestedById}
                          </strong>{" "}
                          • {formatDateTime(req.createdAt)} • “{req.reason}”
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <form action={reviewDeletionRequestAction}>
                          <input
                            type="hidden"
                            name="requestId"
                            value={req.id}
                          />
                          <input
                            type="hidden"
                            name="decision"
                            value="APPROVE"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Approve & Delete
                          </button>
                        </form>
                        <form action={reviewDeletionRequestAction}>
                          <input
                            type="hidden"
                            name="requestId"
                            value={req.id}
                          />
                          <input
                            type="hidden"
                            name="decision"
                            value="REJECT"
                          />
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Reject
                          </button>
                        </form>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isDeveloper ? (
              <DeveloperRolesManager
                roles={allGroups.map((g) => ({
                  id: g.id,
                  name: g.name,
                  description: g.description,
                  permissions: groupPermMap.get(g.id) || [],
                }))}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {allGroups.map((g) => {
                  const perms = groupPermMap.get(g.id) || [];
                  const permDash =
                    ROLE_PERMANENT_DASHBOARD[g.id as GroupId] || null;
                  return (
                    <div
                      key={g.id}
                      className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Shield className="w-4 h-4 text-[#0a6c7a]" />
                          {g.name} ({g.id})
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                          Locked (Developer Only)
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {g.description}
                      </p>
                      {permDash && (
                        <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                          Permanent Dashboard: {permDash.label} ({permDash.path})
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {perms.map((p) => (
                          <span
                            key={p}
                            className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                              permDash?.permission === p
                                ? "bg-[#e9f6f8] border border-[#0a6c7a]/30 text-[#07222b] font-bold"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: ALERTS */}
        {activeTab === "alerts" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-slate-600">
                Showing only alerts and assignments you are directly involved in
                {unreadAlertsCount > 0 ? ` (${unreadAlertsCount} unread)` : ""}.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unreadAlertsCount > 0 && (
                  <form action={markAllNotificationsReadAction}>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark All Read
                    </button>
                  </form>
                )}
                {myNotifications.length > 0 && (
                  <form action={clearAllNotificationsAction}>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear All
                    </button>
                  </form>
                )}
                <form action={runRemindersNowAction}>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Run Reminder Sweep
                  </button>
                </form>
              </div>
            </div>

            <div className="space-y-3">
              {myNotifications.map((n) => {
                const linkHref =
                  n.entityType === "LEAD" && n.entityId
                    ? `/leads/${n.entityId}`
                    : n.entityType === "JOB" && n.entityId
                      ? `/jobs/${n.entityId}`
                      : n.entityType === "WEB_SEO_TASK"
                        ? "/websites-seo"
                        : n.entityType === "CONTRACT"
                          ? "/contracts"
                          : n.entityType === "PAYMENT"
                            ? "/finance"
                            : null;

                return (
                  <div
                    key={n.id}
                    className={`bg-white border rounded-xl p-4 shadow-xs space-y-2 ${
                      n.status === "READ"
                        ? "border-slate-200 opacity-75"
                        : "border-indigo-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-400">
                          {n.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {n.channel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            NOTIF_STATUS_BADGE[n.status] || ""
                          }`}
                        >
                          {n.status}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(n.createdAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {n.status !== "READ" && (
                          <form action={markNotificationReadAction}>
                            <input
                              type="hidden"
                              name="notificationId"
                              value={n.id}
                            />
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Mark Read
                            </button>
                          </form>
                        )}
                        <form action={deleteNotificationAction}>
                          <input
                            type="hidden"
                            name="notificationId"
                            value={n.id}
                          />
                          <button
                            type="submit"
                            title="Clear notification"
                            className="inline-flex items-center gap-1 px-2 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </div>
                    </div>

                    <div className="text-sm font-semibold text-slate-900">
                      {n.title}
                    </div>
                    <p className="text-xs text-slate-600 whitespace-pre-line">
                      {n.message}
                    </p>

                    {linkHref && (
                      <Link
                        href={linkHref}
                        className="inline-block text-xs font-semibold text-[#0a6c7a] hover:underline"
                      >
                        Open {n.entityId || "record"} →
                      </Link>
                    )}
                  </div>
                );
              })}

              {myNotifications.length === 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-400">
                  No alerts or assignments for you right now.
                </div>
              )}
            </div>
          </div>
        )}
        {/* TAB 5: R2 PHOTOS MANAGER */}
        {activeTab === "photos" && (() => {
          const userNameMap = new Map(rawUsers.map((u) => [u.id, u.name]));
          const leadNameMap = new Map(
            allLeadsForPhotos.map((l) => [l.id, l.customerName])
          );
          const jobInfoMap = new Map(allJobsForPhotos.map((j) => [j.id, j]));
          const dbPhotoByKey = new Map(allJobPhotos.map((p) => [p.r2Key, p]));

          const seenKeys = new Set<string>();
          const photoRows: {
            id: string;
            jobId: string | null;
            phase: string;
            r2Key: string;
            sizeBytes: number;
            isOrphaned: boolean;
            createdAt: string;
            formattedDate: string;
            uploadedByName: string;
            customerName: string;
            serviceType: string;
            serviceAddress: string;
          }[] = [];

          // 1. Live objects from Cloudflare R2 (includes orphaned files from deleted jobs!)
          for (const obj of r2LiveObjects) {
            seenKeys.add(obj.key);
            const dbPhoto = dbPhotoByKey.get(obj.key);
            const job = dbPhoto ? jobInfoMap.get(dbPhoto.jobId) : undefined;
            const keyParts = obj.key.split("/");
            const parsedJobId =
              dbPhoto?.jobId ||
              (keyParts[0] === "jobs" && keyParts[1] ? keyParts[1] : null);
            const parsedPhase =
              dbPhoto?.phase ||
              (keyParts[2]?.toUpperCase() === "AFTER"
                ? "AFTER"
                : keyParts[2]?.toUpperCase() === "BEFORE"
                  ? "BEFORE"
                  : "FILE");
            const createdAt = dbPhoto?.createdAt || obj.uploaded;

            photoRows.push({
              id: dbPhoto?.id || keyParts[keyParts.length - 1] || obj.key,
              jobId: parsedJobId,
              phase: parsedPhase,
              r2Key: obj.key,
              sizeBytes: obj.size,
              isOrphaned: !dbPhoto || !job,
              createdAt,
              formattedDate: formatDateTime(createdAt),
              uploadedByName: dbPhoto
                ? userNameMap.get(dbPhoto.uploadedById) || dbPhoto.uploadedById
                : "R2 Bucket",
              customerName: job
                ? leadNameMap.get(job.leadId) || "Customer"
                : "Deleted Job",
              serviceType: job?.serviceType || "Orphaned R2 Object",
              serviceAddress: job?.serviceAddress || "—",
            });
          }

          // 2. Any D1 photo rows not yet in R2 list
          for (const p of allJobPhotos) {
            if (seenKeys.has(p.r2Key)) continue;
            const job = jobInfoMap.get(p.jobId);
            photoRows.push({
              id: p.id,
              jobId: p.jobId,
              phase: p.phase,
              r2Key: p.r2Key,
              sizeBytes: 0,
              isOrphaned: !job,
              createdAt: p.createdAt,
              formattedDate: formatDateTime(p.createdAt),
              uploadedByName: userNameMap.get(p.uploadedById) || p.uploadedById,
              customerName: job
                ? leadNameMap.get(job.leadId) || "Customer"
                : "Deleted Job",
              serviceType: job?.serviceType || "Cleaning Job",
              serviceAddress: job?.serviceAddress || "—",
            });
          }

          photoRows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          return <AdminR2PhotosManager photos={photoRows} />;
        })()}
      </div>
    </AppShell>
  );
}
