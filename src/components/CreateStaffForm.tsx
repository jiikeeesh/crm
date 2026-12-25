"use client";

import { useActionState, useEffect, useState } from "react";
import { createUserAction } from "@/actions/admin";
import { Check, Copy, KeyRound, UserPlus, X } from "lucide-react";

export function CreateStaffForm({
  isDeveloper = false,
}: {
  isDeveloper?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createUserAction, undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pending]);

  const copyPassword = async (pw: string) => {
    try {
      await navigator.clipboard.writeText(pw);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <>
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer transition"
        >
          <UserPlus className="w-4 h-4 text-[#f5b841]" />
          Add New Staff
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add New Staff"
          className="fixed inset-0 z-50 bg-[#07222b]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 crm-backdrop-in"
          onClick={() => {
            if (!pending) setOpen(false);
          }}
        >
          <div
            className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col crm-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Branded Popup Header */}
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold truncate">Add New Staff</h3>
                  <p className="text-[11px] text-[#9ed6e0]/80 truncate">
                    Auto-generates staff code &amp; random first-login password
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {state?.error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {state.error}
                </div>
              )}

              {state?.created && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <KeyRound className="w-4 h-4 text-emerald-600" />
                    Staff Account Created — Temporary Password Generated
                  </div>
                  <div className="text-xs text-emerald-800 space-y-1">
                    <div>
                      <strong>{state.created.name}</strong> (
                      {state.created.staffCode} / @{state.created.username} /{" "}
                      {state.created.email})
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-emerald-700">
                        Temporary Password:
                      </span>
                      <code className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 font-mono text-sm font-bold text-slate-900 select-all">
                        {state.created.temporaryPassword}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          copyPassword(state.created!.temporaryPassword)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p
                      className={`text-[11px] pt-1 font-medium ${
                        state.created.emailStatus === "SENT"
                          ? "text-emerald-700"
                          : "text-amber-800"
                      }`}
                    >
                      {state.created.emailStatus === "SENT"
                        ? `Welcome email sent to ${state.created.email}.`
                        : `Email status: ${state.created.emailStatus}${
                            state.created.emailResponse
                              ? ` (${state.created.emailResponse})`
                              : ""
                          }. Share the temporary password above manually if needed.`}{" "}
                      The user will be required to set a new personal password
                      on their first login.
                    </p>
                  </div>
                </div>
              )}

              <form action={action} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Full Name *
                    </label>
                    <input
                      name="name"
                      required
                      placeholder="Full Name"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Username
                    </label>
                    <input
                      name="username"
                      placeholder="e.g. alex"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Email Address *
                    </label>
                    <input
                      name="email"
                      type="email"
                      required
                      placeholder="staff@squeakykleaners.com.au"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Phone Number (optional)
                    </label>
                    <input
                      name="phone"
                      type="tel"
                      placeholder="04XX XXX XXX"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Role Group *
                    </label>
                    <select
                      name="groupId"
                      defaultValue="SALES_REP"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="SALES_REP">SALES_REP (SLS-XXX)</option>
                      <option value="CLEANER">CLEANER (CLN-XXX)</option>
                      <option value="DESIGN">DESIGN (DSN-XXX)</option>
                      <option value="MANAGER">MANAGER (MGR-XXX)</option>
                      <option value="OWNER">OWNER (OWN-XXX)</option>
                      {isDeveloper && (
                        <option value="DEVELOPER">
                          DEVELOPER (DEV-XXX — Hidden)
                        </option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Assigned Shift
                    </label>
                    <select
                      name="shift"
                      defaultValue="ANY"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="ANY">Shift: Any / Management</option>
                      <option value="AM">Shift: AM (Morning Sales)</option>
                      <option value="PM">Shift: PM (Evening Sales)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Commission Rate (0–1, e.g. 0.10 = 10%)
                    </label>
                    <input
                      name="commissionRate"
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      defaultValue="0.10"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={pending}
                    className="px-5 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-xs font-bold rounded-xl cursor-pointer shadow-xs"
                  >
                    {pending ? "Creating..." : "Create Staff & Generate Password"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
