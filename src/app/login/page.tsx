"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/actions/auth";
import { ShieldCheck, Lock, Mail, Sparkles } from "lucide-react";

const DEMO_ACCOUNTS = [
  {
    label: "Owner",
    email: "owner@sparkleclean.crm",
    desc: "Full access: Dashboard, Finance, Admin RBAC, Leads, Jobs",
    badge: "bg-indigo-100 text-indigo-800",
  },
  {
    label: "Manager",
    email: "manager@sparkleclean.crm",
    desc: "Verify deposits, approve exceptions, dispatch, finance & handover",
    badge: "bg-emerald-100 text-emerald-800",
  },
  {
    label: "Sales Rep 1 (Morning Shift)",
    email: "rep1@sparkleclean.crm",
    desc: "SALES_REP role • Shares leads, shift handoff notes & dispatch requests with Rep 2",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "Sales Rep 2 (Evening Shift)",
    email: "rep2@sparkleclean.crm",
    desc: "Same SALES_REP role • Picks up Rep 1's leads & exchanges shift handoff info",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "Cleaner (Maria Gonzalez)",
    email: "cleaner1@sparkleclean.crm",
    desc: "Cleaner Portal only: view job offers & Accept or Decline",
    badge: "bg-teal-100 text-teal-800",
  },
];

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, undefined);
  const [email, setEmail] = useState("owner@sparkleclean.crm");
  const [password, setPassword] = useState("password123");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-8 shadow-2xl">
        <div className="flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-medium mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              One Record, One ID • RBAC Protected
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              SparkleClean Operations CRM
            </h1>
            <p className="text-sm text-slate-400 mt-2">
              Sign in with your individual staff account. Route and Server
              Action permissions are enforced via Windows-style Role Groups
              (Owner, Manager, Sales Rep).
            </p>
          </div>

          <form action={formAction} className="mt-6 space-y-4">
            {state?.error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
                {state.error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Staff Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  name="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  name="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={pending}
              className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition cursor-pointer"
            >
              {pending ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>

        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white mb-1">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              Demo Staff Accounts
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Click any role below to autofill credentials (password:{" "}
              <code className="text-slate-200">password123</code>).
            </p>
            <div className="space-y-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("password123");
                  }}
                  className="w-full text-left p-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-white">
                      {acc.label}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${acc.badge}`}
                    >
                      {acc.email.split("@")[0].toUpperCase()}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{acc.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-500">
            Database auto-seeds on first sign-in with sample Leads (SK-L001–004),
            Cleaners (CLN-001–003), Jobs (JOB-001–002), and Payments (PAY-001–003).
          </div>
        </div>
      </div>
    </div>
  );
}
