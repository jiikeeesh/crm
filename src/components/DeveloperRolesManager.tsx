"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ALL_PERMISSIONS,
  PERMISSION_SECTIONS,
  ROLE_PERMANENT_DASHBOARD,
  type GroupId,
} from "@/lib/rbac";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Save,
  Shield,
  Trash2,
} from "lucide-react";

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
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create custom role modal/panel state
  const [showCreate, setShowCreate] = useState(false);
  const [newRoleId, setNewRoleId] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRolePerms, setNewRolePerms] = useState<string[]>([]);
  const [creatingRole, setCreatingRole] = useState(false);

  // Delete role confirm modal
  const [deletingRole, setDeletingRole] = useState<RoleWithPermissions | null>(
    null
  );

  const editingRole = roles.find((r) => r.id === editingRoleId) || null;

  const enterRole = (role: RoleWithPermissions) => {
    setEditingRoleId(role.id);
    setDraftPerms([...role.permissions]);
    setShowCreate(false);
    setError(null);
    setNotice(null);
  };

  const toggleDraftPerm = (perm: string) => {
    if (editingRole?.id === "DEVELOPER" && perm === "admin:manage") return;
    setDraftPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSaveRole = async () => {
    if (!editingRole) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_PERMISSIONS",
          groupId: editingRole.id,
          permissions: draftPerms,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not save role permissions.");
      } else {
        setNotice(
          `Saved ${draftPerms.length} permission(s) for ${editingRole.name} (${editingRole.id}).`
        );
        setEditingRoleId(null);
        router.refresh();
      }
    } catch {
      setError("Network error while saving role permissions.");
    } finally {
      setSaving(false);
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
          permissions: newRolePerms,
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
        setNewRolePerms([]);
        setShowCreate(false);
        setNotice(`Created role "${data.id}" and saved its permissions.`);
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
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DELETE_ROLE",
          groupId: deletingRole.id,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not delete custom role.");
      } else {
        setNotice(
          `Deleted custom role "${deletingRole.name}" (${deletingRole.id}).`
        );
        if (editingRoleId === deletingRole.id) setEditingRoleId(null);
        router.refresh();
      }
    } catch {
      setError("Network error while deleting role.");
    } finally {
      setSaving(false);
      setDeletingRole(null);
    }
  };

  // Focused Role Editor View (after clicking into a role)
  if (editingRole) {
    const isProtected = PROTECTED_ROLES.has(editingRole.id);
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditingRoleId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Roles
            </button>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0a6c7a]" />
                Edit Role: {editingRole.name} ({editingRole.id})
              </h2>
              <p className="text-xs text-slate-500">{editingRole.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDraftPerms([...ALL_PERMISSIONS])}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Select All ({ALL_PERMISSIONS.length})
            </button>
            {editingRole.id !== "DEVELOPER" && (
              <button
                type="button"
                onClick={() => setDraftPerms([])}
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
              >
                Clear All
              </button>
            )}
            {!isProtected && (
              <button
                type="button"
                onClick={() => setDeletingRole(editingRole)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-semibold cursor-pointer transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Role
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div className="text-xs font-bold text-slate-700">
            Tick permissions to assign ({draftPerms.length} of{" "}
            {ALL_PERMISSIONS.length} selected):
          </div>
          {PERMISSION_SECTIONS.map((section) => (
            <div
              key={section.title}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0a6c7a]">
                {section.title}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {section.items.map(({ key: perm, label }) => {
                  const checked = draftPerms.includes(perm);
                  const locked =
                    editingRole.id === "DEVELOPER" && perm === "admin:manage";
                  return (
                    <button
                      key={perm}
                      type="button"
                      disabled={locked}
                      onClick={() => toggleDraftPerm(perm)}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        checked
                          ? "bg-[#e9f6f8] border-[#0a6c7a] text-[#07222b]"
                          : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">
                          {label}
                        </div>
                        <div className="font-mono text-[10px] opacity-70 truncate">
                          {perm}
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? "bg-[#0a6c7a] border-[#0a6c7a] text-white"
                            : "bg-white border-slate-300"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => setEditingRoleId(null)}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveRole()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-xs"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving Changes..." : "Save Permissions"}
          </button>
        </div>

        <ConfirmModal
          open={Boolean(deletingRole)}
          title={`Delete Role "${deletingRole?.name || ""}"?`}
          description={`This will permanently remove the custom role (${deletingRole?.id || ""}) and unassign it from any users.`}
          confirmLabel="Delete Role"
          variant="danger"
          loading={saving}
          onConfirm={() => void handleConfirmDeleteRole()}
          onCancel={() => !saving && setDeletingRole(null)}
        />
      </div>
    );
  }

  // Overview Mode: Clean closed cards — click "Manage Role" to enter & save
  return (
    <div className="space-y-4">
      <div className="bg-[#f3f8f8] border border-[#cde0e3] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[#07222b] flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#0a6c7a]" />
            Developer Role &amp; Permission Controls
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Select a role below and click <strong>Manage Role</strong> to add or
            remove permissions and save.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {showCreate ? "Close New Role" : "Add New Role"}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateRole}
          className="bg-white border border-[#9ed6e0] rounded-2xl p-5 shadow-xs space-y-4"
        >
          <div className="text-sm font-bold text-slate-900">
            Create New Custom Role
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Role ID *
              </label>
              <input
                required
                value={newRoleId}
                onChange={(e) => setNewRoleId(e.target.value)}
                placeholder="e.g. SUPERVISOR"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Name *
              </label>
              <input
                required
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="e.g. Operations Supervisor"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description
              </label>
              <input
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
                placeholder="Short summary of access"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Initial Permissions ({newRolePerms.length} selected):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {ALL_PERMISSIONS.map((perm) => {
                const checked = newRolePerms.includes(perm);
                return (
                  <button
                    key={perm}
                    type="button"
                    onClick={() =>
                      setNewRolePerms((prev) =>
                        prev.includes(perm)
                          ? prev.filter((p) => p !== perm)
                          : [...prev, perm]
                      )
                    }
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-mono cursor-pointer ${
                      checked
                        ? "bg-[#e9f6f8] border-[#0a6c7a] text-[#07222b] font-semibold"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    <span className="truncate">{perm}</span>
                    {checked && <Check className="w-3 h-3 text-[#0a6c7a] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingRole}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {creatingRole ? "Creating..." : "Create & Save Role"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roles.map((g) => {
          const permDash =
            ROLE_PERMANENT_DASHBOARD[g.id as GroupId] || null;
          return (
          <div
            key={g.id}
            className="bg-white border border-slate-200 hover:border-[#0a6c7a]/60 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4 transition"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Shield className="w-4 h-4 text-[#0a6c7a]" />
                    {g.name} ({g.id})
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{g.description}</p>
                  {permDash && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                      <Lock className="w-3 h-3 text-amber-700" />
                      Permanent Dashboard: {permDash.label} ({permDash.path})
                    </div>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold whitespace-nowrap">
                  {g.permissions.length} perm
                  {g.permissions.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {g.permissions.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">
                    No permissions assigned.
                  </span>
                ) : (
                  g.permissions.map((p) => (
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
                  ))
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => enterRole(g)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                Manage Role
              </button>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
