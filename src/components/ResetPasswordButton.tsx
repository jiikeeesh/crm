"use client";

import { useActionState, useRef, useState } from "react";
import { resetUserPasswordAction } from "@/actions/admin";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Check, Copy, KeyRound } from "lucide-react";

export function ResetPasswordButton({
  userId,
  userName,
}: {
  userId: string;
  userName: string;
}) {
  const [state, action, pending] = useActionState(
    resetUserPasswordAction,
    undefined
  );
  const [copied, setCopied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  const copyPw = async (pw: string) => {
    try {
      await navigator.clipboard.writeText(pw);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-2">
      <form ref={formRef} action={action}>
        <input type="hidden" name="userId" value={userId} />
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {pending ? "Resetting..." : "Reset Password"}
        </button>
      </form>

      <ConfirmModal
        open={confirmOpen}
        title={`Reset password for ${userName}?`}
        description="A new random temporary password will be generated, emailed from no-reply@squeakycrm.com, and they will be required to change it on their next login."
        confirmLabel="Reset Password"
        variant="warning"
        loading={pending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          formRef.current?.requestSubmit();
        }}
      />

      {state?.error && (
        <div className="text-[11px] text-rose-700 font-medium">
          {state.error}
        </div>
      )}

      {state?.reset && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-1">
          <div className="font-semibold text-amber-900">
            New temporary password (emailed to {state.reset.email}):
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="px-2 py-0.5 rounded bg-white border border-amber-300 font-mono font-bold text-slate-900 select-all">
              {state.reset.temporaryPassword}
            </code>
            <button
              type="button"
              onClick={() => copyPw(state.reset!.temporaryPassword)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <div className="text-[11px] text-amber-800">
            User must set a new personal password on next login.
          </div>
        </div>
      )}
    </div>
  );
}
