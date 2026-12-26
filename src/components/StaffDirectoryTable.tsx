"use client";

import { useActionState, useState } from "react";
import {
  updateUserAction,
  updateUserGroupsAction,
} from "@/actions/admin";
import { sendRoleAgreementAction } from "@/actions/contracts";
import { directDeleteRecordAction } from "@/actions/deletions";
import { ResetPasswordButton } from "@/components/ResetPasswordButton";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { getDefaultRoleScheduleForGroups } from "@/lib/contract-template";
import { ChevronRight, FileText, Send, Shield, Trash2, UserCog, X } from "lucide-react";

export interface StaffDirectoryUser {
  id: string;
  staffCode: string | null;
  username: string | null;
  name: string;
  email: string;
  phone: string | null;
  shift: string | null;
  commissionRate: number;
  isActive: boolean;
  mustChangePassword: boolean;
  groups: string[];
}

export interface StaffRoleOption {
  id: string;
  name: string;
}

export function StaffDirectoryTable({
  users,
  roles,
  currentUserId,
  canSendRoleAgreement = false,
}: {
  users: StaffDirectoryUser[];
  roles: StaffRoleOption[];
  currentUserId: string;
  canSendRoleAgreement?: boolean;
}) {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [showRoleAgreement, setShowRoleAgreement] = useState(false);
  const [roleState, roleAction, sendingRole] = useActionState(
    sendRoleAgreementAction,
    undefined
  );
  const selectedUser = selectedUserId
    ? users.find((u) => u.id === selectedUserId) || null
    : null;
  const selectedRoleDefaults = selectedUser
    ? getDefaultRoleScheduleForGroups(selectedUser.groups, selectedUser.shift)
    : null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-slate-900">
          Staff Directory ({users.length})
        </div>
        <span className="text-xs text-slate-500">
          Click a staff member to edit details or change roles
        </span>
      </div>

      {/* Mobile Staff List */}
      <div className="md:hidden divide-y divide-slate-100">
        {users.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => setSelectedUserId(u.id)}
            className="w-full text-left p-4 hover:bg-slate-50 transition flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[#0a6c7a] bg-[#e9f6f8] px-2 py-0.5 rounded">
                  {u.staffCode || u.id}
                </span>
                <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                  {(u.commissionRate * 100).toFixed(0)}%
                </span>
                {!u.isActive && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">
                    Inactive
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-slate-900 truncate">
                {u.name}
              </div>
              <div className="flex flex-wrap gap-1">
                {u.groups.length > 0 ? (
                  u.groups.map((gid) => (
                    <span
                      key={gid}
                      className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold"
                    >
                      {gid}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-slate-400">No role</span>
                )}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>

      {/* Desktop Staff Table (Clean 4-column overview) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">ID</th>
              <th className="px-5 py-3">Employee Name</th>
              <th className="px-5 py-3">Commission</th>
              <th className="px-5 py-3">Role</th>
              <th className="px-5 py-3 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr
                key={u.id}
                onClick={() => setSelectedUserId(u.id)}
                className="hover:bg-[#f3f8f8]/70 transition cursor-pointer"
              >
                <td className="px-5 py-3.5 font-mono text-xs font-bold text-[#0a6c7a]">
                  {u.staffCode || u.id}
                </td>
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <span>{u.name}</span>
                    {!u.isActive && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">
                        Inactive
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-5 py-3.5 text-xs font-semibold text-slate-700">
                  {(u.commissionRate * 100).toFixed(0)}%
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-wrap gap-1.5">
                    {u.groups.length > 0 ? (
                      u.groups.map((gid) => (
                        <span
                          key={gid}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#e9f6f8] border border-[#cde0e3] text-[#07222b] text-[11px] font-semibold"
                        >
                          {gid}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No role</span>
                    )}
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedUserId(u.id);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#0a6c7a] text-slate-700 hover:text-white text-xs font-semibold cursor-pointer transition"
                  >
                    <UserCog className="w-3.5 h-3.5" />
                    Open
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* User Management Modal (Enter User to Change Roles / Edit / Reset Password / Delete) */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedUserId(null)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/15 text-[#f5b841]">
                    {selectedUser.staffCode || selectedUser.id}
                  </span>
                  {selectedUser.username && (
                    <span className="font-mono text-xs text-teal-100/80">
                      @{selectedUser.username}
                    </span>
                  )}
                  {selectedUser.mustChangePassword && (
                    <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[10px] font-semibold">
                      Must Change Password
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold mt-1">{selectedUser.name}</h3>
                <div className="text-xs text-teal-100/80">
                  {selectedUser.email}
                  {selectedUser.phone ? ` • ${selectedUser.phone}` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 overflow-y-auto">
              {/* 1. Role Groups */}
              <form
                key={`modal-roles-${selectedUser.id}-${selectedUser.groups.join(",")}`}
                action={updateUserGroupsAction}
                className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-3"
              >
                <input type="hidden" name="userId" value={selectedUser.id} />
                <div className="text-xs font-bold text-[#07222b] uppercase tracking-wide flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#0a6c7a]" />
                  Assign Role Groups
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {roles.map((g) => (
                    <label
                      key={g.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 cursor-pointer hover:border-[#0a6c7a]"
                    >
                      <input
                        type="checkbox"
                        name="groups"
                        value={g.id}
                        defaultChecked={selectedUser.groups.includes(g.id)}
                        className="accent-[#0a6c7a]"
                      />
                      <span>{g.id}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#07222b] hover:bg-[#0e3642] text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    Save Roles
                  </button>
                </div>
              </form>

              {/* 2. Edit User Profile & Commission */}
              <form
                key={`modal-profile-${selectedUser.id}-${selectedUser.name}-${selectedUser.email}-${selectedUser.commissionRate}-${selectedUser.shift}-${selectedUser.isActive}`}
                action={updateUserAction}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <input type="hidden" name="userId" value={selectedUser.id} />
                {selectedUser.groups.map((gid) => (
                  <input key={gid} type="hidden" name="groups" value={gid} />
                ))}
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Profile, Commission &amp; Shift
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Staff Code
                    </label>
                    <input
                      name="staffCode"
                      defaultValue={selectedUser.staffCode || ""}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Username
                    </label>
                    <input
                      name="username"
                      defaultValue={selectedUser.username || ""}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Full Name
                    </label>
                    <input
                      name="name"
                      required
                      defaultValue={selectedUser.name}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Email
                    </label>
                    <input
                      name="email"
                      type="email"
                      required
                      defaultValue={selectedUser.email}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Phone Number
                    </label>
                    <input
                      name="phone"
                      type="tel"
                      defaultValue={selectedUser.phone || ""}
                      placeholder="Optional"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Commission Rate (0.00 – 0.50)
                    </label>
                    <input
                      name="commissionRate"
                      type="number"
                      step="0.01"
                      min="0"
                      max="0.5"
                      defaultValue={selectedUser.commissionRate}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Shift
                    </label>
                    <select
                      name="shift"
                      defaultValue={selectedUser.shift || "ANY"}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="ANY">Shift: Any</option>
                      <option value="AM">Shift: AM (Morning)</option>
                      <option value="PM">Shift: PM (Evening)</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      name="isActive"
                      defaultChecked={selectedUser.isActive}
                      className="accent-[#0a6c7a]"
                    />
                    Account Active
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    Save Profile
                  </button>
                </div>
              </form>

              {/* 3. Merged Remote Staff & Role Agreement (Admin & Developer only) */}
              {canSendRoleAgreement && selectedRoleDefaults && (
                <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-[#0a6c7a]" />
                        Remote Staff &amp; Role Agreement (Nepal Team)
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Auto-fills{" "}
                        <strong className="text-[#0a6c7a]">
                          {selectedRoleDefaults.assignedRole}
                        </strong>{" "}
                        &bull; Reports to {selectedRoleDefaults.reportingTo}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRoleAgreement((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer"
                    >
                      {showRoleAgreement
                        ? "Hide Form"
                        : "Send Remote Staff & Role Agreement"}
                    </button>
                  </div>

                  {roleState?.error && (
                    <div className="text-xs text-rose-700 font-medium">
                      {roleState.error}
                    </div>
                  )}

                  {roleState?.sent && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                      <strong>
                        Remote Staff &amp; Role Agreement ({roleState.sent.id})
                      </strong>{" "}
                      sent to {roleState.sent.recipientEmail} for{" "}
                      <strong>{roleState.sent.assignedRole}</strong> (Status:{" "}
                      {roleState.sent.emailStatus}).
                    </div>
                  )}

                  {showRoleAgreement && (
                    <form
                      key={`role-agr-${selectedUser.id}-${selectedUser.groups.join(",")}`}
                      action={roleAction}
                      className="space-y-2.5 pt-2 border-t border-amber-200"
                    >
                      <input
                        type="hidden"
                        name="userId"
                        value={selectedUser.id}
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Role / Agreement Name *
                          </label>
                          <input
                            name="assignedRole"
                            required
                            defaultValue={selectedRoleDefaults.assignedRole}
                            placeholder="e.g. Sales Representative, SEO Designer"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Reporting To
                          </label>
                          <input
                            name="reportingTo"
                            defaultValue={selectedRoleDefaults.reportingTo}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Employment Type &amp; Hours
                          </label>
                          <input
                            name="employmentTypeHours"
                            defaultValue="Full-Time Remote (40 hrs/week)"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Start Date
                          </label>
                          <ModernDatePicker
                            name="startDate"
                            mode="date"
                            defaultValue={new Date().toISOString().slice(0, 10)}
                            className="py-1.5 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Selected Shift / Timing
                        </label>
                        <input
                          name="selectedShift"
                          defaultValue={selectedRoleDefaults.selectedShift}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Agreed Pay / Compensation
                        </label>
                        <input
                          name="agreedCompensation"
                          placeholder="e.g. NPR 45,000 / month"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Assigned Duties &amp; KPIs (Section 5)
                        </label>
                        <textarea
                          name="dutiesKpis"
                          rows={2}
                          defaultValue={selectedRoleDefaults.dutiesKpis}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={sendingRole}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#07222b] hover:bg-[#0e3642] disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingRole
                            ? "Sending..."
                            : "Email Remote Staff & Role Agreement"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* 4. Account Security & Deletion */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <ResetPasswordButton
                  userId={selectedUser.id}
                  userName={selectedUser.name}
                />

                {selectedUser.id !== currentUserId && (
                  <ConfirmDeleteFormButton
                    action={directDeleteRecordAction}
                    hiddenFields={{
                      entityType: "USER",
                      entityId: selectedUser.id,
                    }}
                    title={`Delete Staff User "${selectedUser.name}"?`}
                    description={`This will permanently remove ${selectedUser.name} (${selectedUser.email}) from the CRM staff directory.`}
                    confirmLabel="Yes, Delete User"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete User
                  </ConfirmDeleteFormButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
