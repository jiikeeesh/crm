import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { auditLogs, leads, notifications, users, voicemails } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { TechomCallingPanel } from "@/components/TechomCallingPanel";
import { VoicemailsPanel } from "@/components/VoicemailsPanel";
import { checkTechomCallingHealth } from "@/lib/techom-calling";
import { isTechomSmsConfigured } from "@/lib/techom-sms";
import { getRingotelConfig, normalizeDialablePhone } from "@/lib/ringotel";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  Briefcase,
  ExternalLink,
  Globe,
  FileSpreadsheet,
  Mail,
  MessageSquare,
  Phone,
  PhoneCall,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";

interface CallAlertDetails {
  ruleName?: string;
  callerNumber?: string;
  calleeNumber?: string;
  direction?: string;
  duration?: string;
  status?: string;
  sentiment?: string;
  analysisSummary?: string;
  matchedLeadId?: string | null;
}

export default async function OperationsCallsPage() {
  const user = await requirePagePermission("ringotel:call_alerts");
  const canReadLeads = hasPermission(user, "leads:read");
  const canReadJobs = hasPermission(user, "jobs:read");
  const canManageWebSeo = hasPermission(user, "websites_seo:manage");
  const canUseStaffMail = hasPermission(user, "staff_mail:send");
  const canManageSubscriptions = hasPermission(user, "subscriptions:manage");
  const canDeleteVoicemails = hasPermission(user, "records:delete");
  const canSeeMatchedLeads =
    hasPermission(user, "calls:lead_match") && canReadLeads;

  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [rawCallAudits, allLeads, techomHealth, recentSmsRows, savedVoicemails, allUsers] = await Promise.all([
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "CALL_ALERT_RECEIVED"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100),
    db
      .select({
        id: leads.id,
        customerName: leads.customerName,
        email: leads.email,
        phone: leads.phone,
        serviceType: leads.serviceType,
        address: leads.address,
        serviceArea: leads.serviceArea,
        quotedAmount: leads.quotedAmount,
        status: leads.status,
        depositStatus: leads.depositStatus,
        preferredDate: leads.preferredDate,
        leadOwnerId: leads.leadOwnerId,
      })
      .from(leads),
    checkTechomCallingHealth(),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.channel, "SMS"))
      .orderBy(desc(notifications.createdAt))
      .limit(40),
    db
      .select()
      .from(voicemails)
      .orderBy(desc(voicemails.createdAt))
      .limit(100),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);

  const userNameMap = new Map(allUsers.map((u) => [u.id, u.name]));

  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const ringotelCfg = getRingotelConfig();

  const callAlerts = rawCallAudits.map((row) => {
    let details: CallAlertDetails = {};
    try {
      details = row.details ? (JSON.parse(row.details) as CallAlertDetails) : {};
    } catch {
      details = {};
    }
    const matchedLeadId =
      details.matchedLeadId ||
      (row.entityType === "LEAD" ? row.entityId : null);
    const matchedLead = matchedLeadId ? leadMap.get(matchedLeadId) || null : null;
    return {
      id: row.id,
      createdAt: row.createdAt,
      formattedTime: formatDateTime(row.createdAt),
      ruleName: details.ruleName || "Call Alert",
      callerNumber: details.callerNumber || "",
      calleeNumber: details.calleeNumber || "",
      direction: details.direction || "CALL",
      duration: details.duration || "",
      status: details.status || "",
      sentiment: details.sentiment || "",
      analysisSummary: details.analysisSummary || "",
      matchedLeadId,
      matchedLead,
    };
  });

  const matchedCount = callAlerts.filter((c) => Boolean(c.matchedLead)).length;
  const unmatchedCount = callAlerts.length - matchedCount;

  return (
    <AppShell user={user} activePath={canReadJobs ? "/jobs" : "/leads"}>
      <div className="space-y-6">
        {/* Header + Operations Pill Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <PhoneCall className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              Calls &amp; AI Call Alerts
            </h1>
            <p className="text-sm text-slate-500">
              Live Techom Cloud Phone alerts, AI call analysis, and 1-click lead
              creation for Sales, Owner &amp; Developer.
            </p>
          </div>

          <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5 self-start sm:self-center">
            <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              {canReadLeads && (
                <Link
                  href="/leads"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  Leads
                </Link>
              )}
              {canReadJobs && (
                <Link
                  href="/jobs"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Briefcase className="w-4 h-4" />
                  Jobs
                </Link>
              )}
              <Link
                href="/calls"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs whitespace-nowrap"
              >
                <PhoneCall className="w-4 h-4" />
                Calls
              </Link>
              {canManageWebSeo && (
                <Link
                  href="/websites-seo"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Globe className="w-4 h-4" />
                  Design
                </Link>
              )}
              {canUseStaffMail && (
                <Link
                  href="/jobs?tab=staff-mail"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" />
                  Mail
                </Link>
              )}
              {canManageSubscriptions && (
                <Link
                  href="/records"
                  prefetch={true}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Subscriptions
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Total Call Alerts Logged
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {callAlerts.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Webhook: /api/webhooks/call-alerts
            </div>
          </div>
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-emerald-800">
              Matched to CRM Leads
            </div>
            <div className="text-2xl font-bold text-emerald-900 mt-1">
              {matchedCount}
            </div>
            <div className="text-[11px] text-emerald-700 mt-0.5">
              Auto-logged onto Lead activity timeline
            </div>
          </div>
          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 shadow-xs flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-amber-800">
                New / Unmatched Callers
              </div>
              <div className="text-2xl font-bold text-amber-900 mt-1">
                {unmatchedCount}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">
                Ready for 1-click Lead creation
              </div>
            </div>
            <a
              href={ringotelCfg.webAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#07222b] hover:bg-[#0a6c7a] text-white text-[11px] font-semibold transition shrink-0"
            >
              Portal
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Live Techom Calling API Panel (Recent Calls, Transcripts & AI Analysis) */}
        <TechomCallingPanel initialHealth={techomHealth} />

        {/* Saved Voicemails & Archived Call Recordings (D1 + Cloudflare R2) */}
        <VoicemailsPanel
          canDelete={canDeleteVoicemails}
          initialVoicemails={savedVoicemails.map((v) => ({
            id: v.id,
            leadId: v.leadId,
            source: v.source,
            callerName: v.callerName,
            callerPhone: v.callerPhone,
            contentType: v.contentType,
            sizeBytes: v.sizeBytes,
            durationSeconds: v.durationSeconds,
            notes: v.notes,
            uploadedByName: userNameMap.get(v.uploadedById) || v.uploadedById,
            formattedDate: formatDateTime(v.createdAt),
          }))}
        />

        {/* Automated Customer SMS System (4 Triggers — API-Ready Queue) */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0a6c7a]" />
              <h2 className="text-sm font-bold text-slate-900">
                Automated SMS Queue &amp; Rules ({recentSmsRows.length})
              </h2>
            </div>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isTechomSmsConfigured()
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {isTechomSmsConfigured()
                ? "Live • Connected to sms.hosted-saas.com"
                : "API-Ready • Auto-delivers once SMS API key is added"}
            </span>
          </div>

          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <div className="font-bold text-[#07222b]">1. Lead Created</div>
              <div className="text-slate-500 mt-0.5">
                Auto Thank-You SMS with service &amp; phone
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <div className="font-bold text-[#07222b]">2. Quote Sent</div>
              <div className="text-slate-500 mt-0.5">
                SMS alert that official quote was sent to email
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <div className="font-bold text-[#07222b]">3. Lead Follow-Up</div>
              <div className="text-slate-500 mt-0.5">
                Auto 2-day follow-up SMS for open leads
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <div className="font-bold text-[#07222b]">4. Job Completed</div>
              <div className="text-slate-500 mt-0.5">
                Thank-you for service + Google Review SMS
              </div>
            </div>
          </div>

          {recentSmsRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No automated SMS messages queued or sent yet. New leads, sent
              quotes, follow-ups, and completed jobs will appear here
              automatically.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {recentSmsRows.map((sms) => {
                const dialable = normalizeDialablePhone(
                  sms.recipientContact || ""
                );
                return (
                  <div
                    key={sms.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs hover:bg-slate-50/60"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#e9f6f8] text-[#07222b] font-bold text-[10px]">
                          {sms.eventType.replaceAll("_", " ")}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            sms.status === "SENT"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {sms.status}
                        </span>
                        <span className="font-mono font-semibold text-slate-700">
                          {sms.recipientContact || "—"}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(sms.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        {sms.message}
                      </p>
                    </div>
                    {dialable && (
                      <a
                        href={`sms:${dialable}?body=${encodeURIComponent(sms.message)}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-[11px] font-semibold shrink-0 self-start"
                      >
                        <MessageSquare className="w-3 h-3" />
                        Send Now (Phone)
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Incoming Call Alerts & AI Analysis Feed */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0a6c7a]" />
              <h2 className="text-sm font-bold text-slate-900">
                Incoming Techom Call Alerts &amp; AI Analysis ({callAlerts.length})
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              POST https://squeakycrm.com/api/webhooks/call-alerts
            </span>
          </div>

          {callAlerts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <PhoneCall className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                No call alerts received yet
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Whenever a call triggers an alert rule in{" "}
                <strong>calling.techomsystems.com.au</strong>, it will appear
                here automatically with its AI analysis and 1-click Lead link.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {callAlerts.map((c) => {
                const dialable = normalizeDialablePhone(c.callerNumber);
                const prefillText = [
                  c.callerNumber,
                  c.ruleName ? `Call Alert: ${c.ruleName}` : "",
                  c.analysisSummary,
                ]
                  .filter(Boolean)
                  .join(" — ");

                return (
                  <div
                    key={c.id}
                    className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-3 hover:bg-slate-50/70 transition"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-[#e9f6f8] text-[#07222b] border border-[#cde0e3] font-bold">
                          {c.ruleName}
                        </span>
                        {c.direction && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {c.direction}
                          </span>
                        )}
                        {c.status && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                            {c.status}
                          </span>
                        )}
                        {c.sentiment && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                            Sentiment: {c.sentiment}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {c.formattedTime}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900">
                        {c.callerNumber || "Unknown Caller"}
                        {c.calleeNumber && (
                          <span className="font-normal text-slate-400 text-xs ml-2">
                            → {c.calleeNumber}
                          </span>
                        )}
                        {c.duration && (
                          <span className="font-normal text-slate-500 text-xs ml-2">
                            • {c.duration}
                          </span>
                        )}
                      </div>

                      {c.analysisSummary && (
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                          {c.analysisSummary}
                        </p>
                      )}

                      {canSeeMatchedLeads && c.matchedLead && (
                        <div className="mt-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-slate-700 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-emerald-900 bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                              {c.matchedLead.id}
                            </span>
                            <strong className="text-slate-900">
                              {c.matchedLead.customerName}
                            </strong>
                            <span className="px-1.5 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800">
                              {c.matchedLead.status.replaceAll("_", " ")}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold">
                              Deposit: {c.matchedLead.depositStatus.replaceAll("_", " ")}
                            </span>
                          </div>
                          <div>
                            <strong>{c.matchedLead.serviceType}</strong> • Quote:{" "}
                            <strong>
                              A${Number(c.matchedLead.quotedAmount || 0).toFixed(2)} incl. GST
                            </strong>{" "}
                            • Owner:{" "}
                            <strong>
                              {userNameMap.get(c.matchedLead.leadOwnerId) ||
                                c.matchedLead.leadOwnerId}
                            </strong>
                            {c.matchedLead.preferredDate
                              ? ` • Date: ${c.matchedLead.preferredDate}`
                              : ""}
                          </div>
                          <div className="text-slate-600">
                            {c.matchedLead.address} ({c.matchedLead.serviceArea})
                            {c.matchedLead.email ? ` • ${c.matchedLead.email}` : ""}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {dialable && (
                        <a
                          href={`tel:${dialable}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#0a6c7a]" />
                          Call Back
                        </a>
                      )}
                      {c.matchedLead ? (
                        <Link
                          href={`/leads/${c.matchedLead.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                        >
                          Open Lead ({c.matchedLead.id})
                        </Link>
                      ) : (
                        canReadLeads && (
                          <Link
                            href={`/leads?shareText=${encodeURIComponent(prefillText)}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Create Lead
                          </Link>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
