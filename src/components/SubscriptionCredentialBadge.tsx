"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Mail } from "lucide-react";

export function SubscriptionCredentialBadge({
  accountEmail,
  accountPassword,
}: {
  accountEmail?: string | null;
  accountPassword?: string | null;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<"email" | "password" | null>(
    null
  );

  if (!accountEmail && !accountPassword) return null;

  const handleCopy = async (value: string, field: "email" | "password") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-1.5">
      {accountEmail && (
        <span className="inline-flex items-center justify-between sm:justify-start gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 max-w-full min-w-0">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Mail className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
            <span className="text-[11px] text-slate-500 shrink-0">Account ID:</span>
            <span className="font-mono font-semibold text-slate-900 break-all sm:truncate">
              {accountEmail}
            </span>
          </span>
          <button
            type="button"
            onClick={() => handleCopy(accountEmail, "email")}
            title="Copy Account Email / ID"
            className="p-1 text-slate-400 hover:text-[#0a6c7a] cursor-pointer shrink-0"
          >
            {copiedField === "email" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </span>
      )}

      {accountPassword && (
        <span className="inline-flex items-center justify-between sm:justify-start gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 max-w-full min-w-0">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="text-[11px] text-slate-500 shrink-0">Password:</span>
            <span className="font-mono font-semibold text-slate-900 break-all">
              {showPassword ? accountPassword : "••••••••••"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              title={showPassword ? "Hide Password" : "Show Password"}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(accountPassword, "password")}
              title="Copy Password"
              className="p-1 text-slate-400 hover:text-[#0a6c7a] cursor-pointer"
            >
              {copiedField === "password" ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </span>
        </span>
      )}
    </div>
  );
}
