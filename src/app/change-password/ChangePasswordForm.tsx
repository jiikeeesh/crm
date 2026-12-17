"use client";

import { useActionState } from "react";
import { changeOwnPasswordAction } from "@/actions/auth";
import { KeyRound, ShieldCheck } from "lucide-react";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(
    changeOwnPasswordAction,
    undefined
  );

  return (
    <form action={action} className="space-y-4">
      {state?.error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {state.error}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          New Personal Password (min 8 characters)
        </label>
        <input
          name="newPassword"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Enter your new password"
          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#046bd2]"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Confirm New Password
        </label>
        <input
          name="confirmPassword"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#046bd2]"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full py-2.5 px-4 bg-[#046bd2] hover:bg-[#045cb4] disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
      >
        <ShieldCheck className="w-4 h-4" />
        {pending ? "Updating Password..." : "Save New Password & Continue"}
      </button>

      <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1.5 pt-1">
        <KeyRound className="w-3.5 h-3.5 text-slate-400" />
        Must be different from your temporary password.
      </p>
    </form>
  );
}
