"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/actions/auth";
import { Lock, User, Sparkles } from "lucide-react";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, undefined);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  return (
    <div className="min-h-screen bg-[#f3f8f8] text-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#cde0e3] rounded-2xl shadow-xl overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#0a6c7a]" />
        <div className="bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a5a68] px-6 py-5 text-white">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className="w-14 h-14 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b841]/15 border border-[#f5b841]/40 text-[#f5b841] text-[11px] font-semibold mb-1.5">
                <Sparkles className="w-3 h-3 text-[#f5b841]" />
                Squeaky Kleaners &bull; Greater Sydney
              </div>
              <h1 className="text-xl font-bold tracking-tight leading-tight">
                Staff Sign In
              </h1>
              <p className="text-xs text-[#cdeaf0]/85 mt-0.5">
                Sign in with your Email, Username, or Staff Code.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-7">
          <form action={formAction} className="space-y-4">
            {state?.error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {state.error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email, Username, or Staff Code
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  name="identifier"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter email, username, or staff code"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pending}
              className="w-full py-2.5 px-4 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-sm transition cursor-pointer"
            >
              {pending ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-2">
            <span>Need a password reset? Contact your Manager or Admin.</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">
            squeakykleaners.com.au &bull; Operations CRM
          </div>
        </div>
      </div>
    </div>
  );
}
