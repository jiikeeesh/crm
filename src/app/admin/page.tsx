import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  commissionRules,
  deletionRequests,
  groupPermissions,
  groups,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import {
  createServiceTypeAction,
  createUserAction,
  toggleServiceTypeActiveAction,
  updateCommissionRulesAction,
  updateUserAction,
  updateUserGroupsAction,
} from "@/actions/admin";
import {
  directDeleteRecordAction,
  reviewDeletionRequestAction,
} from "@/actions/deletions";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Shield, UserPlus, Sparkles, Award, Trash2 } from "lucide-react";

export default async function AdminPage() {
  const user = await requirePagePermission("admin:manage");
  const db = await getDb();
  await ensureSeeded(db);

  const [
    allUsers,
    allGroups,
    allUserGroups,
    allGroupPerms,
    allServiceTypes,
    ruleRows,
    pendingDeleteReqs,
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
  ]);

  const userNameMap = new Map(allUsers.map((u) => [u.id, u.name]));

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

  const groupPermMap = new Map<string, string[]>();
  for (const gp of allGroupPerms) {
    const arr = groupPermMap.get(gp.groupId) || [];
    arr.push(gp.permission);
    groupPermMap.set(gp.groupId, arr);
  }

  return (
    <AppShell user={user} activePath="/admin">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Admin & Windows-Style Role Groups (RBAC)
          </h1>
          <p className="text-sm text-slate-500">
            Manage individual staff accounts and assign them to Role Groups
            (OWNER, MANAGER, SALES_REP). Permissions are inherited from groups
            and enforced in both Next.js Proxy and every Server Action.
          </p>
        </div>

        {/* Pending Deletion Requests Queue (Owner Approval) */}
        {pendingDeleteReqs.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Pending Deletion Requests ({pendingDeleteReqs.length})
            </div>
            <div className="space-y-2.5">
              {pendingDeleteReqs.map((req) => (
                <div
                  key={req.id}
                  className="bg-white border border-rose-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3"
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
                      • {formatDateTime(req.createdAt)} • Reason: “{req.reason}”
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <form action={reviewDeletionRequestAction}>
                      <input type="hidden" name="requestId" value={req.id} />
                      <input type="hidden" name="decision" value="APPROVE" />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Approve & Delete
                      </button>
                    </form>
                    <form action={reviewDeletionRequestAction}>
                      <input type="hidden" name="requestId" value={req.id} />
                      <input type="hidden" name="decision" value="REJECT" />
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
          </div>
        )}

        {/* Create User */}
        <form
          action={createUserAction}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            Create Staff Login (auto-assigns OWN / MGR / SLS / CLN code)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
            <input
              name="name"
              required
              placeholder="Full Name"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              name="username"
              placeholder="Username (e.g. alex)"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              name="email"
              type="email"
              required
              placeholder="staff@squeakykleaners.com"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              name="password"
              type="password"
              required
              minLength={6}
              placeholder="Initial password"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              name="groupId"
              defaultValue="SALES_REP"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="SALES_REP">SALES_REP (SLS-XXX)</option>
              <option value="CLEANER">CLEANER (CLN-XXX)</option>
              <option value="MANAGER">MANAGER (MGR-XXX)</option>
              <option value="OWNER">OWNER (OWN-XXX)</option>
            </select>
            <input
              name="commissionRate"
              type="number"
              step="0.01"
              min="0"
              max="0.5"
              defaultValue="0.10"
              title="Commission Rate (e.g. 0.10 = 10%)"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Create Staff Account
          </button>
        </form>

        {/* Users -> Groups */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
            Staff Members & Group Memberships
          </div>

          {/* Mobile Staff Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {allUsers.map((u) => {
              const assigned = userGroupMap.get(u.id) || [];
              return (
                <div key={u.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {u.staffCode || u.id}
                      </span>
                      {u.username && (
                        <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                          @{u.username}
                        </span>
                      )}
                      <div className="text-sm font-bold text-slate-900">
                        {u.name}
                        {!u.isActive && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px]">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </div>
                    <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                      {(u.commissionRate * 100).toFixed(0)}% comm
                    </span>
                  </div>
                  <details className="pt-2 border-t border-slate-100">
                    <summary className="text-xs font-semibold text-indigo-700 cursor-pointer select-none">
                      Edit User Details & Groups
                    </summary>
                    <form
                      action={updateUserAction}
                      className="mt-2.5 space-y-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200"
                    >
                      <input type="hidden" name="userId" value={u.id} />
                      <input
                        name="name"
                        required
                        defaultValue={u.name}
                        placeholder="Full Name"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          name="staffCode"
                          defaultValue={u.staffCode || ""}
                          placeholder="Code (e.g. SLS-001)"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                        <input
                          name="username"
                          defaultValue={u.username || ""}
                          placeholder="Username"
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <input
                        name="email"
                        type="email"
                        required
                        defaultValue={u.email}
                        placeholder="Email"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          name="commissionRate"
                          type="number"
                          step="0.01"
                          min="0"
                          max="0.5"
                          defaultValue={u.commissionRate}
                          title="Commission Rate (0.10 = 10%)"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                        <input
                          name="newPassword"
                          type="password"
                          minLength={6}
                          placeholder="New password (optional)"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div className="flex flex-wrap gap-3">
                        {allGroups.map((g) => (
                          <label
                            key={g.id}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700"
                          >
                            <input
                              type="checkbox"
                              name="groups"
                              value={g.id}
                              defaultChecked={assigned.includes(g.id)}
                              className="rounded border-slate-300"
                            />
                            {g.id}
                          </label>
                        ))}
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          name="isActive"
                          defaultChecked={u.isActive}
                          className="rounded border-slate-300"
                        />
                        Account Active
                      </label>
                      <button
                        type="submit"
                        className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Save User Changes
                      </button>
                    </form>
                  </details>
                  {u.id !== user.id && (
                    <form action={directDeleteRecordAction}>
                      <input type="hidden" name="entityType" value="USER" />
                      <input type="hidden" name="entityId" value={u.id} />
                      <button
                        type="submit"
                        className="w-full py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Delete User
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Staff Table (md and up) */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">User ID</th>
                <th className="px-4 py-3">Name & Email</th>
                <th className="px-4 py-3">Commission Rate</th>
                <th className="px-4 py-3">Assigned Role Groups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allUsers.map((u) => {
                const assigned = userGroupMap.get(u.id) || [];
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="font-bold text-indigo-700">
                        {u.staffCode || u.id}
                      </div>
                      {u.username && (
                        <div className="text-[11px] text-slate-500">
                          @{u.username}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {u.name}
                        {!u.isActive && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px]">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                      {(u.commissionRate * 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-3 space-y-2">
                      <form
                        action={updateUserGroupsAction}
                        className="flex flex-wrap items-center gap-3"
                      >
                        <input type="hidden" name="userId" value={u.id} />
                        {allGroups.map((g) => (
                          <label
                            key={g.id}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700"
                          >
                            <input
                              type="checkbox"
                              name="groups"
                              value={g.id}
                              defaultChecked={assigned.includes(g.id)}
                              className="rounded border-slate-300"
                            />
                            {g.id}
                          </label>
                        ))}
                        <button
                          type="submit"
                          className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded cursor-pointer"
                        >
                          Save Groups
                        </button>
                      </form>

                      <div className="flex flex-wrap items-center gap-4">
                        <details>
                          <summary className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer select-none">
                            Edit User
                          </summary>
                          <form
                            action={updateUserAction}
                            className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-2 gap-2.5 max-w-lg"
                          >
                            <input type="hidden" name="userId" value={u.id} />
                            {assigned.map((gid) => (
                              <input
                                key={gid}
                                type="hidden"
                                name="groups"
                                value={gid}
                              />
                            ))}
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Unique Code
                              </label>
                              <input
                                name="staffCode"
                                defaultValue={u.staffCode || ""}
                                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Username
                              </label>
                              <input
                                name="username"
                                defaultValue={u.username || ""}
                                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Name
                              </label>
                              <input
                                name="name"
                                required
                                defaultValue={u.name}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Email
                              </label>
                              <input
                                name="email"
                                type="email"
                                required
                                defaultValue={u.email}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Commission Rate (0.10 = 10%)
                              </label>
                              <input
                                name="commissionRate"
                                type="number"
                                step="0.01"
                                min="0"
                                max="0.5"
                                defaultValue={u.commissionRate}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Reset Password (optional)
                              </label>
                              <input
                                name="newPassword"
                                type="password"
                                minLength={6}
                                placeholder="Leave blank to keep"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                              />
                            </div>
                            <div className="md:col-span-2 flex items-center justify-between pt-1">
                              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                <input
                                  type="checkbox"
                                  name="isActive"
                                  defaultChecked={u.isActive}
                                  className="rounded border-slate-300"
                                />
                                Active
                              </label>
                              <button
                                type="submit"
                                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded cursor-pointer"
                              >
                                Save User
                              </button>
                            </div>
                          </form>
                        </details>

                        {u.id !== user.id && (
                          <form action={directDeleteRecordAction}>
                            <input
                              type="hidden"
                              name="entityType"
                              value="USER"
                            />
                            <input type="hidden" name="entityId" value={u.id} />
                            <button
                              type="submit"
                              className="text-xs font-semibold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                            >
                              Delete User
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>

        {/* Service Types Management */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              Service Types Catalog (Used in Leads & Quotes)
            </div>
            <form
              action={createServiceTypeAction}
              className="grid grid-cols-1 md:grid-cols-12 gap-3"
            >
              <input
                name="name"
                required
                placeholder="Service Name (e.g. Airbnb Turnover, Carpet Steam)"
                className="md:col-span-4 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                name="defaultPrice"
                type="number"
                step="0.01"
                min="0"
                defaultValue="250"
                placeholder="Default Price ($)"
                className="md:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                name="description"
                placeholder="Short description (optional)"
                className="md:col-span-4 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="md:col-span-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Add Service Type
              </button>
            </form>
          </div>

          {/* Mobile Service Type Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {allServiceTypes.map((st) => (
              <div key={st.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[11px] font-bold text-indigo-700">
                      {st.id}
                    </span>
                    <div className="text-sm font-bold text-slate-900">
                      {st.name}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {formatCurrency(st.defaultPrice)}
                  </div>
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

          {/* Desktop Service Types Table (md and up) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Service Name</th>
                  <th className="px-4 py-3">Default Price</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allServiceTypes.map((st) => (
                  <tr key={st.id}>
                    <td className="px-4 py-3 font-mono text-xs text-indigo-700">
                      {st.id}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {st.name}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {formatCurrency(st.defaultPrice)}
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

        {/* Commission Split Rules (Approval & Payout Gating) */}
        <form
          action={updateCommissionRulesAction}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Award className="w-4 h-4 text-indigo-600" />
                Approved Commission Split Rules
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Controls how sales commissions are split across Lead Owner,
                Converted By, and Assisted By (must sum to 100%).
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                activeRule.isApproved
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {activeRule.isApproved ? "Approved & Active" : "Pending Approval"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Rule Name
              </label>
              <input
                name="name"
                defaultValue={activeRule.name}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Lead Owner Share (%)
              </label>
              <input
                name="ownerSharePct"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={activeRule.ownerSharePct}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Converted By Share (%)
              </label>
              <input
                name="converterSharePct"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={activeRule.converterSharePct}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Assisted By Share (%)
              </label>
              <input
                name="assistantSharePct"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={activeRule.assistantSharePct}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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
                  className="rounded border-slate-300"
                />
                Lock payout until Final Payment Checked / Fully Paid
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  name="isApproved"
                  defaultChecked={activeRule.isApproved}
                  className="rounded border-slate-300"
                />
                Rules Approved (enable automated calculations)
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Save & Approve Rules
            </button>
          </div>
        </form>

        {/* Role Groups -> Permissions Reference */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {allGroups.map((g) => {
            const perms = groupPermMap.get(g.id) || [];
            return (
              <div
                key={g.id}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Shield className="w-4 h-4 text-indigo-600" />
                  {g.name} ({g.id})
                </div>
                <p className="text-xs text-slate-500 mt-1">{g.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {perms.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
