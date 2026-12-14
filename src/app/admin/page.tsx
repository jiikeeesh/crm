import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { groupPermissions, groups, userGroups, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { createUserAction, updateUserGroupsAction } from "@/actions/admin";
import { Shield, UserPlus } from "lucide-react";

export default async function AdminPage() {
  const user = await requirePagePermission("admin:manage");
  const db = await getDb();
  await ensureSeeded(db);

  const [allUsers, allGroups, allUserGroups, allGroupPerms] = await Promise.all([
    db.select().from(users),
    db.select().from(groups),
    db.select().from(userGroups),
    db.select().from(groupPermissions),
  ]);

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

        {/* Create User */}
        <form
          action={createUserAction}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            Create Staff Login
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              name="name"
              required
              placeholder="Full Name"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              name="email"
              type="email"
              required
              placeholder="staff@sparkleclean.crm"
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
              <option value="SALES_REP">SALES_REP</option>
              <option value="CLEANER">CLEANER</option>
              <option value="MANAGER">MANAGER</option>
              <option value="OWNER">OWNER</option>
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

        {/* Users -> Groups Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-bold text-slate-900">
            Staff Members & Group Memberships
          </div>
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
                    <td className="px-4 py-3 font-mono text-xs text-indigo-700">
                      {u.id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{u.name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                      {(u.commissionRate * 100).toFixed(0)}%
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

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
