"use client";

import { useActionState, useState } from "react";
import { createUserAction } from "@/actions/admin";
import { Check, Copy, KeyRound } from "lucide-react";

export function CreateStaffForm({
  isDeveloper = false,
}: {
  isDeveloper?: boolean;
}) {
  const [state, action, pending] = useActionState(createUserAction, undefined);
  const [copied, setCopied] = useState(false);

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
    <div className="p-5 pt-2 border-t border-slate-100 space-y-4">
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
              <strong>{state.created.name}</strong> ({state.created.staffCode} /
              @{state.created.username} / {state.created.email})
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-emerald-700">Temporary Password:</span>
              <code className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 font-mono text-sm font-bold text-slate-900 select-all">
                {state.created.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={() => copyPassword(state.created!.temporaryPassword)}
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
                ? `Welcome email (Name, Username, Email & Password) sent via Titan SMTP to ${state.created.email}.`
                : `Email status: ${state.created.emailStatus}${state.created.emailResponse ? ` (${state.created.emailResponse})` : ""}. Share the temporary password above manually if needed.`}{" "}
              The user will be required to set a new personal password on their
              first login.
            </p>
          </div>
        </div>
      )}

      <form action={action} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            name="name"
            required
            placeholder="Full Name *"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <input
            name="username"
            placeholder="Username (e.g. alex)"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <input
            name="email"
            type="email"
            required
            placeholder="staff@squeakykleaners.com.au *"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <input
            name="phone"
            type="tel"
            placeholder="Phone Number (optional)"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl"
          />
          <select
            name="groupId"
            defaultValue="SALES_REP"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
          >
            <option value="SALES_REP">SALES_REP (SLS-XXX)</option>
            <option value="CLEANER">CLEANER (CLN-XXX)</option>
            <option value="DESIGN">DESIGN (DSN-XXX)</option>
            <option value="MANAGER">MANAGER (MGR-XXX)</option>
            <option value="OWNER">OWNER (OWN-XXX)</option>
            {isDeveloper && (
              <option value="DEVELOPER">DEVELOPER (DEV-XXX — Hidden)</option>
            )}
          </select>
          <select
            name="shift"
            defaultValue="ANY"
            title="Assigned Shift (for Sales Reps)"
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
          >
            <option value="ANY">Shift: Any / Management</option>
            <option value="AM">Shift: AM (Morning Sales)</option>
            <option value="PM">Shift: PM (Evening Sales)</option>
          </select>
          <div className="flex items-center border border-slate-300 rounded-xl bg-white overflow-hidden">
            <span className="px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 whitespace-nowrap">
              Commission (0–1)
            </span>
            <input
              name="commissionRate"
              type="number"
              step="0.01"
              min="0"
              max="1"
              defaultValue="0.10"
              title="Commission Rate (e.g. 0.10 = 10%)"
              className="w-full px-3 py-2 text-sm bg-white focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            A random temporary password is automatically generated and required
            to be changed on first login.
          </p>
          <button
            type="submit"
            disabled={pending}
            className="px-4 py-2 bg-[#046bd2] hover:bg-[#045cb4] disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer"
          >
            {pending ? "Creating..." : "Create Staff & Generate Password"}
          </button>
        </div>
      </form>
    </div>
  );
}
