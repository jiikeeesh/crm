"use client";

import { useState } from "react";
import {
  Phone,
  ExternalLink,
  Copy,
  Check,
  Eye,
  EyeOff,
  ChevronDown,
  Smartphone,
} from "lucide-react";

interface RingotelConnectCardProps {
  domain: string;
  username: string;
  password: string | null;
  portalUrl: string;
  webAppUrl: string;
  callAlertsWebhookUrl?: string;
}

export function RingotelConnectCard({
  domain,
  username,
  password,
  portalUrl,
  webAppUrl,
  callAlertsWebhookUrl = "https://squeakycrm.com/api/webhooks/call-alerts",
}: RingotelConnectCardProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyVal = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="bg-white border border-[#cde0e3] rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="p-2.5 rounded-xl bg-[#07222b] text-[#f5b841] shrink-0">
            <Phone className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Ringotel Business Phone &amp; SMS
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Sales &bull; Admin &bull; Dev
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Sign in on desktop, mobile, or web for customer calling &amp; SMS.
              Click <strong>Call via Ringotel</strong> on any Lead to dial
              directly.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={webAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold transition"
          >
            Open Ringotel
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Credentials Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-3 border-t border-slate-100">
        {/* Domain */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500">
              Domain
            </span>
            <button
              type="button"
              onClick={() => copyVal("domain", domain)}
              className="text-slate-400 hover:text-[#0a6c7a] cursor-pointer"
              title="Copy domain"
            >
              {copiedField === "domain" ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <div className="font-mono font-bold text-slate-900 mt-1 select-all truncate">
            {domain}
          </div>
        </div>

        {/* Username */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase text-slate-500">
              Username
            </span>
            <button
              type="button"
              onClick={() => copyVal("username", username)}
              className="text-slate-400 hover:text-[#0a6c7a] cursor-pointer"
              title="Copy username"
            >
              {copiedField === "username" ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <div className="font-mono font-bold text-slate-900 mt-1 select-all truncate">
            {username}
          </div>
        </div>

        {/* Password */}
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase text-amber-800">
              Password
            </span>
            {password && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-amber-700 hover:text-amber-950 cursor-pointer"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => copyVal("password", password)}
                  className="text-amber-700 hover:text-amber-950 cursor-pointer"
                  title="Copy password"
                >
                  {copiedField === "password" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>
          <div className="font-mono font-bold text-amber-950 mt-1 truncate">
            {password
              ? showPassword
                ? password
                : "••••••••••••••"
              : "Set RINGOTEL_PASSWORD in env"}
          </div>
        </div>
      </div>

      {/* Techom Call Alerts Webhook URL */}
      <div className="p-3 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wide text-[#0a6c7a]">
            Techom Call Alerts Webhook URL (POST JSON)
          </div>
          <div className="font-mono text-[11px] font-semibold text-slate-800 truncate mt-0.5 select-all">
            {callAlertsWebhookUrl}
          </div>
        </div>
        <button
          type="button"
          onClick={() => copyVal("webhook", callAlertsWebhookUrl)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-[#cde0e3] text-[#07222b] text-[11px] font-semibold cursor-pointer shrink-0"
        >
          {copiedField === "webhook" ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Copy URL
            </>
          )}
        </button>
      </div>

      {/* Click-to-Call Setup Tip */}
      <details className="group rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
        <summary className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer list-none">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-[#0a6c7a]" />
            How to enable 1-Click CRM Calling &amp; SMS with Ringotel
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <ol className="mt-2.5 space-y-1.5 list-decimal list-inside text-[11px] leading-relaxed">
          <li>
            Install the{" "}
            <a
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0a6c7a] font-semibold underline"
            >
              Ringotel Desktop or Mobile App
            </a>{" "}
            and sign in with Domain <strong>{domain}</strong> + Username{" "}
            <strong>{username}</strong>.
          </li>
          <li>
            In Windows/Mac settings, set <strong>Ringotel</strong> as your
            default handler for <code className="font-mono">tel:</code> links so{" "}
            <strong>Call via Ringotel</strong> on every Lead dials instantly.
          </li>
          <li>
            Use <strong>SMS via Ringotel</strong> on any Lead to pick a
            pre-filled Squeaky Kleaners template, copy &amp; open Ringotel, and
            log the SMS straight to the Lead&apos;s timeline.
          </li>
        </ol>
      </details>
    </div>
  );
}
