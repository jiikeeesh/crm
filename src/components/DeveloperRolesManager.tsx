"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ALL_PERMISSIONS } from "@/lib/rbac";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Plus, Shield, Trash2, X } from "lucide-react";

export interface RoleWithPermissions {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}

const PROTECTED_ROLES = new Set([
  "DEVELOPER",
  "OWNER",
  "MANAGER",
  "SALES_REP",
  "CLEANER",
  "DESIGN",
]);

export function DeveloperRolesManager({
  roles,
}: {
  roles: RoleWithPermissions[];
}) {
  const router = useRouter();
  const [selectedAddByRole, setSelectedAddByRole] = useState<
    Record<string, string>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create custom role state
  const [newRoleId, setNewRoleId] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [creatingRole, setCreatingRole] = useState(false);

  // Delete role confirm modal
  const [deletingRole, setDeletingRole] = useState<RoleWithPermissions | null>(
    null
  );

  const callRoleApi = async (
    payload: Record<string, unknown>,
    key: string,
    successText: string
  ) => {
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Failed to update role permissions.");
      } else {
        setNotice(successText);
        router.refresh();
      }
    } catch {
      setError("Network error while updating role permissions.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRole(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ROLE",
          groupId: newRoleId.trim(),
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not create role.");
      } else {
        setNewRoleId("");
        setNewRoleName("");
        setNewRoleDesc("");
        setNotice(`Created new role "${data.id}". You can now add permissions to it.`);
        router.refresh();
      }
    } catch {
      setError("Network error while creating role.");
    } finally {
      setCreatingRole(false);
    }
  };

  const handleConfirmDeleteRole = async () => {
    if (!deletingRole) return;
    await callRoleApi(
      { action: "DELETE_ROLE", groupId: deletingRole.id },
      `del-role-${deletingRole.id}`,
      `Deleted custom role "${deletingRole.name}" (${deletingRole.id}).`
    );
    setDeletingRole(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#f3f8f8] border border-[#cde0e3] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[#07222b] flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#0a6c7a]" />
            Developer Role &amp; Permission Controls
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Click <strong>×</strong> on any permission to remove it, or add
            permissions to any role below. Changes take effect immediately.
          </p>
        </div>

        <details className="w-full sm:w-auto">
          <summary className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer select-none">
            <Plus className="w-3.5 h-3.5" />
            Add New Role
          </summary>
          <form
            onSubmit={handleCreateRole}
            className="mt-3 p-4 bg-white border border-slate-200 rounded-xl shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            <input
              required
              value={newRoleId}
              onChange={(e) => setNewRoleId(e.target.value)}
              placeholder="Role ID (e.g. SUPERVISOR)"
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
            />
            <input
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Display Name (e.g. Supervisor)"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <input
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Short description"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={creatingRole}
                className="px-3.5 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                {creatingRole ? "Creating..." : "Create Role"}
              </button>
            </div>
          </form>
        </details>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roles.map((g) => {
          const assignedSet = new Set(g.permissions);
          const availableToAdd = ALL_PERMISSIONS.filter(
            (p) => !assignedSet.has(p)
          );
          const nextPerm = selectedAddByRole[g.id] || availableToAdd[0] || "";
          const isProtected = PROTECTED_ROLES.has(g.id);

          return (
            <div
              key={g.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Shield className="w-4 h-4 text-[#0a6c7a]" />
                      {g.name} ({g.id})
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {g.description}
                    </p>
                  </div>
                  {!isProtected && (
                    <button
                      type="button"
                      onClick={() => setDeletingRole(g)}
                      title="Delete custom role"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-semibold cursor-pointer transition"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  )}
                </div>

                {/* Assigned Permission Pills with Delete (×) */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {g.permissions.length === 0 ? (
                    <span className="text-xs text-slate-400 italic">
                      No permissions assigned.
                    </span>
                  ) : (
                    g.permissions.map((p) => {
                      const isLockedDevAdmin =
                        g.id === "DEVELOPER" && p === "admin:manage";
                      const removeKey = `rm-${g.id}-${p}`;
                      return (
                        <span
                          key={p}
                          className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px]"
                        >
                          <span>{p}</span>
                          {!isLockedDevAdmin && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void callRoleApi(
                                  {
                                    action: "REMOVE_PERMISSION",
                                    groupId: g.id,
                                    permission: p,
                                  },
                                  removeKey,
                                  `Removed "${p}" from ${g.name}.`
                                )
                              }
                              title={`Remove ${p}`}
                              className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-40"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Add Permission Row */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                {availableToAdd.length > 0 ? (
                  <>
                    <select
                      value={nextPerm}
                      onChange={(e) =>
                        setSelectedAddByRole((prev) => ({
                          ...prev,
                          [g.id]: e.target.value,
                        }))
                      }
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    >
                      {availableToAdd.map((perm) => (
                        <option key={perm} value={perm}>
                          {perm}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyKey !== null || !nextPerm}
                      onClick={() =>
                        void callRoleApi(
                          {
                            action: "ADD_PERMISSION",
                            groupId: g.id,
                            permission: nextPerm,
                          },
                          `add-${g.id}-${nextPerm}`,
                          `Added "${nextPerm}" to ${g.name}.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        void callRoleApi(
                          { action: "ADD_ALL_PERMISSIONS", groupId: g.id },
                          `add-all-${g.id}`,
                          `Granted all permissions to ${g.name}.`
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      Add All
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Has all permissions
                  </span>
                )}
                {g.id !== "DEVELOPER" && g.permissions.length > 0 && (
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void callRoleApi(
                        { action: "CLEAR_PERMISSIONS", groupId: g.id },
                        `clear-${g.id}`,
                        `Cleared all permissions from ${g.name}.`
                      )
                    }
                    className="ml-auto px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(deletingRole)}
        title={`Delete Role "${deletingRole?.name || ""}"?`}
        description={`This will permanently remove the custom role (${deletingRole?.id || ""}) and unassign it from any users.`}
        confirmLabel="Delete Role"
        variant="danger"
        loading={busyKey !== null}
        onConfirm={() => void handleConfirmDeleteRole()}
        onCancel={() => busyKey === null && setDeletingRole(null)}
      />
    </div>
  );
}
