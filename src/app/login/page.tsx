"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/actions/auth";
import { ShieldCheck, Lock, User, Sparkles } from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    label: "Owner",
    code: "OWN-001",
    username: "elena",
    email: "owner@squeakykleaners.com",
    desc: "Full access: Dashboard, Finance, Admin RBAC, Leads, Jobs",
    badge: "bg-indigo-100 text-indigo-800",
  },
  {
    label: "Manager",
    code: "MGR-001",
    username: "marcus",
    email: "manager@squeakykleaners.com",
    desc: "Verify deposits, dispatch, finance & handover",
    badge: "bg-emerald-100 text-emerald-800",
  },
  {
    label: "Sales Rep 1 (Morning)",
    code: "SLS-001",
    username: "priya",
    email: "rep1@squeakykleaners.com",
    desc: "Shared leads pipeline & shift handoff",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "Sales Rep 2 (Evening)",
    code: "SLS-002",
    username: "jordan",
    email: "rep2@squeakykleaners.com",
    desc: "Same SALES_REP role • picks up AM leads",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "Cleaner (Maria)",
    code: "CLN-001",
    username: "maria",
    email: "cleaner1@squeakykleaners.com",
    desc: "Cleaner Portal: Accept/Decline & on-site updates",
    badge: "bg-teal-100 text-teal-800",
  },
];

const SHOW_DEMO_LOGIN = process.env.NEXT_PUBLIC_HIDE_DEMO_LOGIN !== "true";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, undefined);
  const [identifier, setIdentifier] = useState(SHOW_DEMO_LOGIN ? "OWN-001" : "");
  const [password, setPassword] = useState("");

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div
        className={`w-full ${
          SHOW_DEMO_LOGIN ? "max-w-4xl grid-cols-1 md:grid-cols-2" : "max-w-md grid-cols-1"
        } grid bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden`}
      >
        {/* Left: Clean White Sign-In Form */}
        <div className="p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5 text-[#00d084]" />
              Squeaky Kleaners • Greater Sydney, NSW
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Staff Sign In
            </h1>
            <p className="text-sm text-slate-600 mt-1.5">
              Sign in with your <strong>Email</strong>,{" "}
              <strong>Username</strong>, or <strong>Unique Code</strong> (OWN,
              MGR, SLS, CLN).
            </p>
          </div>

          <form action={formAction} className="mt-6 space-y-4">
            {state?.error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {state.error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email, Username, or Unique Code
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  name="identifier"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="OWN-001, priya, or staff@squeakykleaners.com"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pending}
              className="w-full py-2.5 px-4 bg-[#046bd2] hover:bg-[#045cb4] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-sm transition cursor-pointer"
            >
              {pending ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-400">
            squeakykleaners.com.au • Operations CRM
          </div>
        </div>

        {/* Right: Squeaky Kleaners Navy Demo Accounts Panel (hidden when NEXT_PUBLIC_HIDE_DEMO_LOGIN=true) */}
        {SHOW_DEMO_LOGIN && (
        <div className="bg-[#0f1f38] text-slate-100 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-white mb-1">
              <ShieldCheck className="w-4 h-4 text-[#00d084]" />
              Quick Demo Access
            </div>
            <p className="text-xs text-sky-200/75 mb-4">
              Tap any role to autofill its unique code (password:{" "}
              <code className="text-white font-semibold">password123</code>).
            </p>
            <div className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.code);
                    setPassword("password123");
                  }}
                  className="w-full text-left p-3 rounded-xl bg-[#162b4d] hover:bg-[#1d3761] border border-[#244475] transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      {acc.label}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full ${acc.badge}`}
                    >
                      {acc.code}
                    </span>
                  </div>
                  <div className="text-[11px] text-sky-200/80 mt-0.5 font-mono">
                    @{acc.username} • {acc.email}
                  </div>
                  <div className="text-xs text-sky-100/70 mt-1">{acc.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
