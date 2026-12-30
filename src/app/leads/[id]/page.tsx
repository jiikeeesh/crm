import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { getCachedIntegrationSettings } from "@/lib/cache";
import {
  jobs,
  leadActivities,
  leads,
  notifications,
  paymentLinks,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import { StepProgressBar } from "@/components/StepProgressBar";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import { RingotelDialerActions } from "@/components/RingotelDialerActions";
import { getRingotelConfig, normalizeDialablePhone } from "@/lib/ringotel";
import {
  addLeadActivityAction,
  approveDepositExceptionAndBookAction,
  manualUnlockQuoteGateAction,
  submitDepositAction,
  updateLeadAction,
  verifyDepositAndBookAction,
} from "@/actions/leads";
import { LeadQuoteInvoiceForm } from "@/components/LeadQuoteInvoiceForm";
import { GstAmountInput } from "@/components/GstAmountInput";
import { LeadCallRecordsCard } from "@/components/LeadCallRecordsCard";
import {
  LeadSmsPanel,
  type LeadSmsHistoryItem,
} from "@/components/LeadSmsPanel";
import { LeadScopeItemsCard } from "@/components/LeadScopeItemsCard";
import {
  buildItemizedQuoteRows,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
import {
  directDeleteRecordAction,
  requestDeletionAction,
} from "@/actions/deletions";
import { StripePaymentQrCard } from "@/components/StripePaymentQrCard";
import {
  DEPOSIT_TOTAL_AUD,
  getPaymentLinkExpiresAt,
} from "@/lib/stripe-checkout";
import {
  DEPOSIT_STATUS_COLORS,
  formatCurrency,
  LEAD_STATUS_COLORS,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  getAllowedShiftOptions,
  getDefaultShiftOption,
  getShiftRoutingHint,
  isDeveloperUser,
  isManagerOrOwner,
} from "@/lib/shift-handoff";
import {
  DEFAULT_LEAD_SOURCES,
  getLeadSourceBadgeClass,
} from "@/lib/lead-sources";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lock,
  Mail,
  ShieldAlert,
  Clock,
  Briefcase,
  Unlock,
  XCircle,
} from "lucide-react";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePagePermission("leads:read");
  const { id } = await params;
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [
    leadRows,
    activities,
    allUsers,
    allUserGroups,
    linkedJobs,
    leadPaymentLinks,
    integrationRows,
    recentSmsNotifs,
    leadEmailNotifs,
  ] = await Promise.all([
    db.select().from(leads).where(eq(leads.id, id)).limit(1),
    db
      .select()
      .from(leadActivities)
      .where(eq(leadActivities.leadId, id))
      .orderBy(desc(leadActivities.createdAt)),
    db.select().from(users),
    db.select().from(userGroups),
    db.select().from(jobs).where(eq(jobs.leadId, id)).limit(1),
    db
      .select()
      .from(paymentLinks)
      .where(eq(paymentLinks.leadId, id))
      .orderBy(desc(paymentLinks.createdAt)),
    getCachedIntegrationSettings(db),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.channel, "SMS"))
      .orderBy(desc(notifications.createdAt))
      .limit(120),
    db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.channel, "EMAIL"),
          eq(notifications.entityId, id)
        )
      )
      .orderBy(desc(notifications.createdAt))
      .limit(30),
  ]);

  const salesEligibleUserIds = new Set(
    allUserGroups
      .filter(
        (ug) =>
          ug.groupId !== "CLEANER" &&
          ug.groupId !== "DEVELOPER" &&
          ug.groupId !== "DESIGN"
      )
      .map((ug) => ug.userId)
  );
  const salesStaff = allUsers.filter((u) => salesEligibleUserIds.has(u.id));

  const paymentCfg = integrationRows;
  const paymentLinksEnabled = Boolean(
    paymentCfg?.paymentProviderApproved &&
      paymentCfg.paymentProvider !== "NONE"
  );

  const lead = leadRows[0];
  if (!lead) notFound();

  const canViewAllLeads = isManagerOrOwner(user) || isDeveloperUser(user);
  if (
    !canViewAllLeads &&
    lead.leadOwnerId !== user.id &&
    lead.assistedById !== user.id &&
    lead.convertedById !== user.id
  ) {
    const transferNotif = await db
      .select({ id: notifications.id, eventType: notifications.eventType })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientUserId, user.id),
          eq(notifications.entityId, lead.id)
        )
      )
      .limit(10);
    const wasTransferredToUser = transferNotif.some(
      (n) =>
        n.eventType === "LEAD_TRANSFERRED" ||
        n.eventType === "LEAD_TRANSFER" ||
        n.eventType === "SHIFT_HANDOFF" ||
        n.eventType === "LEAD_ASSIGNED"
    );
    if (!wasTransferredToUser) {
      redirect("/leads?error=unauthorized");
    }
  }

  const linkedJob = linkedJobs[0] || null;
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const canVerifyDeposit = hasPermission(user, "deposit:verify");
  const canApproveException = hasPermission(user, "deposit:exception");
  const canDirectDelete = hasPermission(user, "records:delete");
  const canRequestDelete = hasPermission(user, "delete:request_lead");

  const leadStepIndex =
    lead.status === "BOOKED" || Boolean(linkedJob)
      ? 4
      : lead.depositStatus === "VERIFIED" ||
          lead.depositStatus === "EXCEPTION_APPROVED" ||
          lead.depositStatus === "SUBMITTED"
        ? 3
        : Boolean(lead.quoteApprovedAt)
          ? 2
          : Boolean(lead.quoteSentAt) || lead.status === "QUOTED"
            ? 1
            : 0;

  return (
    <AppShell user={user} activePath="/leads">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/leads"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Leads Pipeline
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">
                <span className="font-mono text-indigo-700 mr-2">
                  {lead.id}
                </span>
                {lead.customerName}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  LEAD_STATUS_COLORS[lead.status] || ""
                }`}
              >
                {lead.status.replace("_", " ")}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getLeadSourceBadgeClass(
                  lead.leadSource || "Sales Team"
                )}`}
              >
                Source: {lead.leadSource || "Sales Team"}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  DEPOSIT_STATUS_COLORS[lead.depositStatus] || ""
                }`}
              >
                Deposit: {lead.depositStatus.replace("_", " ")}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {lead.phone} {lead.email ? `• ${lead.email}` : ""} •{" "}
              {lead.address} ({lead.serviceArea})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(hasPermission(user, "ringotel:call") ||
              hasPermission(user, "ringotel:sms")) &&
              lead.phone && (
                <RingotelDialerActions
                  leadId={lead.id}
                  customerName={lead.customerName}
                  phone={lead.phone}
                  dialablePhone={normalizeDialablePhone(lead.phone)}
                  serviceType={lead.serviceType}
                  address={lead.address}
                  quotedAmount={lead.quotedAmount}
                  webAppUrl={getRingotelConfig().webAppUrl}
                  canCall={hasPermission(user, "ringotel:call")}
                  canSms={hasPermission(user, "ringotel:sms")}
                />
              )}
            {linkedJob && (
              <Link
                href={`/jobs/${linkedJob.id}`}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition"
              >
                <Briefcase className="w-4 h-4" />
                View Booked Job ({linkedJob.id})
              </Link>
            )}
          </div>
        </div>

        {/* 5-Stage Lead Conversion Stepper (Steps Style #8) */}
        <StepProgressBar
          title="Lead Conversion Progress"
          currentIndex={leadStepIndex}
          steps={[
            { label: "Enquiry Received" },
            { label: "Quote Sent" },
            { label: "Quote Approved" },
            { label: "Booking Deposit" },
            { label: "Job Booked" },
          ]}
        />

        {/* Sticky Quick-Control Bar for 1-click section navigation */}
        <div className="sticky top-14 md:top-2 z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-3 py-2 shadow-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <a
              href="#lead-details"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Details &amp; Edit
            </a>
            <a
              href="#lead-quote"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Quote &amp; Deposit
            </a>
            <a
              href="#lead-activity"
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#0a6c7a] hover:text-white text-slate-700 transition"
            >
              Activity &amp; Handoff
            </a>
          </div>
          <div className="text-xs font-bold text-[#0a6c7a] px-2">
            Quoted: {formatCurrency(lead.quotedAmount)} incl. GST
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 columns: Lead Details + Shared Activity Timeline */}
          <div className="lg:col-span-2 space-y-6">
            {/* Lead Management & Attribution Form */}
            <form
              id="lead-details"
              action={updateLeadAction}
              className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <input type="hidden" name="leadId" value={lead.id} />
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Lead Details & Sales Attribution
                </h2>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Save Changes
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Pipeline Status
                  </label>
                  <select
                    name="status"
                    defaultValue={lead.status}
                    disabled={lead.status === "BOOKED"}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="NEW">NEW</option>
                    <option value="CONTACTED">CONTACTED</option>
                    <option value="FOLLOW_UP">FOLLOW UP</option>
                    <option value="QUOTED">QUOTED</option>
                    <option value="DEPOSIT_PENDING">DEPOSIT PENDING</option>
                    {lead.status === "BOOKED" && (
                      <option value="BOOKED">BOOKED (Locked)</option>
                    )}
                    <option value="LOST">LOST</option>
                  </select>
                  {lead.status !== "BOOKED" && (
                    <p className="text-[11px] text-slate-400 mt-1">
                      BOOKED requires verified $100 deposit or manager exception.
                    </p>
                  )}
                </div>

                <GstAmountInput
                  key={lead.quotedAmount}
                  name="quotedAmount"
                  defaultInclGst={lead.quotedAmount || 0}
                  label="Quoted Amount — Excl. GST ($)"
                  compact
                />

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Preferred Date
                  </label>
                  <ModernDatePicker
                    name="preferredDate"
                    mode="date"
                    defaultValue={lead.preferredDate || ""}
                    placeholder="Select preferred date"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Lead Owner
                  </label>
                  <select
                    name="leadOwnerId"
                    defaultValue={lead.leadOwnerId}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {salesStaff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Converted By
                  </label>
                  <select
                    name="convertedById"
                    defaultValue={lead.convertedById || ""}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Not yet converted</option>
                    {salesStaff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Assisted By (Shared Shift)
                  </label>
                  <select
                    name="assistedById"
                    defaultValue={lead.assistedById || ""}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">None</option>
                    {salesStaff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Lead Source
                  </label>
                  <select
                    name="leadSource"
                    defaultValue={lead.leadSource || "Sales Team"}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from(
                      new Set([
                        ...DEFAULT_LEAD_SOURCES,
                        lead.leadSource || "Sales Team",
                      ])
                    ).map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Or Enter Custom Source Manually (overrides dropdown)
                  </label>
                  <input
                    name="customLeadSource"
                    placeholder="e.g. Real Estate Partner, Local Flyer, Instagram DM..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Notes
                  </label>
                  <textarea
                    name="notes"
                    rows={2}
                    defaultValue={lead.notes || ""}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </form>

            {/* Selected Services & Add-Ons (Editable — syncs to Quote Email/PDF/SMS & Linked Job) */}
            {(() => {
              const scope = parseQuoteScopeDetails(lead.notes);
              const itemized = buildItemizedQuoteRows({
                serviceTitle: lead.serviceType || "Cleaning Service",
                serviceAddress: lead.address,
                totalInclGst: lead.quotedAmount || 0,
                scope,
              });
              const initialScopeItems = itemized.map((li) => {
                const qtyNum = Math.max(1, Number(li.qty) || 1);
                return {
                  title: li.title,
                  qty: qtyNum,
                  rateExGst: Number((li.unitExGst / qtyNum).toFixed(2)),
                };
              });
              return (
                <LeadScopeItemsCard
                  leadId={lead.id}
                  initialItems={initialScopeItems}
                  canEdit={hasPermission(user, "leads:write")}
                  hasLinkedJob={Boolean(linkedJob)}
                />
              );
            })()}

            {/* Live Techom Call Recordings, Transcripts & AI Analysis for this Lead */}
            {(hasPermission(user, "ringotel:access") ||
              hasPermission(user, "ringotel:call_alerts")) &&
              lead.phone && (
                <LeadCallRecordsCard
                  customerPhone={lead.phone}
                  customerName={lead.customerName}
                />
              )}

            {/* Direct Lead SMS Composer (auto company signature) + Old & Automated SMS History */}
            {lead.phone && (() => {
              const leadDigits = lead.phone.replace(/\D/g, "").slice(-9);
              const linkedJobId = linkedJobs[0]?.id || null;
              const eventLabels: Record<string, string> = {
                LEAD_THANK_YOU_SMS: "Auto Thank-You SMS",
                QUOTE_SENT_SMS: "Auto Quote SMS",
                LEAD_FOLLOW_UP_SMS: "Auto Follow-Up SMS",
                JOB_COMPLETED_THANK_YOU_SMS: "Job Review SMS",
                LEAD_MANUAL_SMS: "Manual CRM SMS",
                PAYMENT_LINK_SENT: "Payment Link SMS",
                INBOUND_SMS_REPLY: "Inbound Customer SMS",
              };

              const matchedNotifs = recentSmsNotifs.filter((n) => {
                if (n.entityId === lead.id) return true;
                if (linkedJobId && n.entityId === linkedJobId) return true;
                // Only match unlinked inbound replies sent AFTER this lead was created (never old leads)
                if (
                  !n.entityId &&
                  n.eventType === "INBOUND_SMS_REPLY" &&
                  n.createdAt >= lead.createdAt &&
                  leadDigits.length >= 8 &&
                  n.recipientContact
                ) {
                  return (
                    n.recipientContact.replace(/\D/g, "").slice(-9) ===
                    leadDigits
                  );
                }
                return false;
              });

              const smsItems: { sortKey: string; item: LeadSmsHistoryItem }[] = [];
              for (const n of matchedNotifs) {
                smsItems.push({
                  sortKey: n.createdAt,
                  item: {
                    id: `notif-${n.id}`,
                    source: "SMS_SYSTEM",
                    eventLabel:
                      eventLabels[n.eventType] ||
                      n.eventType.replaceAll("_", " "),
                    status: n.status,
                    message: n.message,
                    createdAtFormatted: formatDateTime(n.createdAt),
                  },
                });
              }

              // Include older SMS logged in Lead Activities (skip duplicates already in SMS_SYSTEM)
              for (const a of activities.filter((act) => act.type === "SMS")) {
                if (a.shiftLabel === "CRM SMS") continue;
                smsItems.push({
                  sortKey: a.createdAt,
                  item: {
                    id: `act-${a.id}`,
                    source: "ACTIVITY",
                    eventLabel: a.shiftLabel || "Logged SMS",
                    status: "LOGGED",
                    message: a.summary,
                    sentBy: userMap.get(a.authorId) || a.authorId,
                    createdAtFormatted: formatDateTime(a.createdAt),
                  },
                });
              }

              smsItems.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

              return (
                <LeadSmsPanel
                  leadId={lead.id}
                  customerName={lead.customerName}
                  phone={lead.phone}
                  dialablePhone={normalizeDialablePhone(lead.phone)}
                  serviceType={lead.serviceType}
                  quotedAmount={lead.quotedAmount}
                  canSend={
                    hasPermission(user, "ringotel:sms") ||
                    hasPermission(user, "leads:write")
                  }
                  history={smsItems.map((x) => x.item)}
                />
              );
            })()}

            {/* Email Delivery Status & History (Sent / Failed / Queued) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0a6c7a]" />
                  Email Delivery Status ({leadEmailNotifs.length})
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  {leadEmailNotifs.filter((e) => e.status === "SENT").length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      {leadEmailNotifs.filter((e) => e.status === "SENT").length} Sent
                    </span>
                  )}
                  {leadEmailNotifs.filter((e) => e.status === "FAILED").length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      <XCircle className="w-3 h-3" />
                      {leadEmailNotifs.filter((e) => e.status === "FAILED").length} Failed
                    </span>
                  )}
                </div>
              </div>

              {leadEmailNotifs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No emails have been sent for this lead yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {leadEmailNotifs.map((em) => {
                    const isFailed = em.status === "FAILED";
                    const isSent = em.status === "SENT";
                    return (
                      <div
                        key={em.id}
                        className={`p-3 rounded-lg border text-xs space-y-1 ${
                          isFailed
                            ? "bg-rose-50/70 border-rose-200"
                            : "bg-slate-50/70 border-slate-200"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isFailed
                                  ? "bg-rose-100 text-rose-800 border-rose-200"
                                  : isSent
                                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                    : "bg-amber-100 text-amber-800 border-amber-200"
                              }`}
                            >
                              {isFailed ? (
                                <XCircle className="w-3 h-3" />
                              ) : isSent ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {em.status}
                            </span>
                            <span className="font-semibold text-slate-800">
                              {em.eventType.replaceAll("_", " ")}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(em.createdAt)}
                          </span>
                        </div>
                        <div className="text-slate-700 font-medium truncate">
                          {em.title}
                        </div>
                        {em.recipientContact && (
                          <div className="text-[11px] text-slate-500">
                            To: <span className="font-mono">{em.recipientContact}</span>
                          </div>
                        )}
                        {isFailed && em.providerResponse && (
                          <div className="text-[11px] text-rose-700 font-medium bg-white/80 border border-rose-200 rounded px-2 py-1">
                            Error: {em.providerResponse}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Shared Shift Activity & Follow-up Timeline */}
            <div
              id="lead-activity"
              className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Shared Shift Activity & Follow-Up Timeline
                </h2>
                <p className="text-xs text-slate-500">
                  {getShiftRoutingHint(user)}
                </p>
              </div>

              <form
                action={addLeadActivityAction}
                className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <input type="hidden" name="leadId" value={lead.id} />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    name="type"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="CALL">Phone Call</option>
                    <option value="SMS">SMS</option>
                    <option value="EMAIL">Email</option>
                    <option value="FOLLOW_UP">Follow-Up</option>
                    <option value="NOTE">Internal Note</option>
                  </select>
                  {isDeveloperUser(user) ? (
                    <select
                      name="shiftLabel"
                      required
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {getAllowedShiftOptions(user).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        type="hidden"
                        name="shiftLabel"
                        value={getDefaultShiftOption(user).value}
                      />
                      <div
                        title="Automatically set from your logged-in account"
                        className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-100 text-slate-700 font-medium flex items-center justify-between gap-2 select-none"
                      >
                        <span className="truncate">
                          {getDefaultShiftOption(user).label}
                        </span>
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                    </>
                  )}
                  <ModernDatePicker
                    name="nextFollowUpAt"
                    mode="datetime"
                    placeholder="Next follow-up date & time"
                  />
                </div>
                <textarea
                  name="summary"
                  required
                  rows={2}
                  placeholder="Log customer interaction, pricing discussion, or shift handoff notes..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Log Activity
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                {activities.map((act) => (
                  <div
                    key={act.id}
                    className="p-3.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-400">
                          {act.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                          {act.type}
                        </span>
                        {act.shiftLabel && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium">
                            {act.shiftLabel}
                          </span>
                        )}
                        <span className="font-semibold text-slate-800">
                          {userMap.get(act.authorId) || act.authorId}
                        </span>
                      </div>
                      <span className="text-slate-400">
                        {formatDateTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 mt-2">{act.summary}</p>
                    {act.nextFollowUpAt && (
                      <div className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                        <Clock className="w-3 h-3" />
                        Follow-up set: {formatDateTime(act.nextFollowUpAt)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Step 1 Quote Approval + Step 2 $100 Advance Deposit Gate */}
          <div className="space-y-6">
            {/* Step 1: Total Quote Invoice & Customer Approval */}
            {lead.status !== "BOOKED" && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#0a6c7a]" />
                    Step 1: Send Cleaning Quote
                  </h2>
                  {lead.quoteApprovedAt ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Customer Approved
                    </span>
                  ) : lead.quoteSentAt ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      <Clock className="w-3 h-3" />
                      Awaiting Approval
                    </span>
                  ) : (
                    <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      Not Sent
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-600">
                  Email the official Squeaky Kleaners quote PDF from{" "}
                  <strong>sales@squeakykleaners.com.au</strong> with an{" "}
                  <strong>&ldquo;Proceed Further&rdquo;</strong>{" "}
                  button. When the customer clicks it, your team is notified and
                  the Advance Deposit Gate unlocks automatically.
                </p>

                {lead.quoteApprovedAt && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                      Advance Deposit Gate Unlocked
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      Approved on {formatDateTime(lead.quoteApprovedAt)}
                    </div>
                  </div>
                )}

                {lead.quoteSentAt && !lead.quoteApprovedAt && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    Quote emailed to{" "}
                    <strong>{lead.email || "customer"}</strong> on{" "}
                    {formatDateTime(lead.quoteSentAt)}. Waiting for customer to
                    click the approval link.
                  </div>
                )}

                <LeadQuoteInvoiceForm
                  key={lead.quotedAmount}
                  leadId={lead.id}
                  defaultAmount={lead.quotedAmount || 0}
                  hasEmail={Boolean(lead.email)}
                  hasPhone={Boolean(lead.phone)}
                  alreadySent={Boolean(lead.quoteSentAt)}
                  isDeveloper={user.groups.includes("DEVELOPER")}
                />
              </div>
            )}

            <div
              id="lead-quote"
              className="scroll-mt-28 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Step 2: $100 Booking Deposit Gate
                </h2>
                <span className="text-xs font-semibold text-slate-600 text-right">
                  {formatCurrency(lead.quotedAmount)} incl. GST{" "}
                  <span className="text-slate-400 font-normal">
                    ({formatCurrency(Number(((lead.quotedAmount || 0) / 1.1).toFixed(2)))} ex. GST)
                  </span>
                </span>
              </div>

              {lead.status === "BOOKED" ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    Booking Confirmed
                  </div>
                  <div className="text-xs text-emerald-900 space-y-1">
                    <div>
                      Deposit Status: <strong>{lead.depositStatus}</strong>
                    </div>
                    {lead.depositAmount > 0 && (
                      <div>
                        Amount: {formatCurrency(lead.depositAmount)} (Ref:{" "}
                        {lead.depositReference})
                      </div>
                    )}
                    {lead.depositExceptionReason && (
                      <div>Exception: {lead.depositExceptionReason}</div>
                    )}
                    <div>
                      Verified By:{" "}
                      {lead.depositVerifiedById
                        ? userMap.get(lead.depositVerifiedById)
                        : "—"}
                    </div>
                    <div>
                      Verified At: {formatDateTime(lead.depositVerifiedAt)}
                    </div>
                  </div>
                </div>
              ) : !lead.quoteApprovedAt && lead.depositStatus === "UNPAID" ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-center">
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-900">
                      Advance Deposit Gate Locked
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Send the <strong>Cleaning Quote</strong> above first.
                      Once the customer clicks the approval link in their email,
                      your team will be notified and this Advance Deposit Gate
                      will unlock automatically.
                    </p>
                  </div>
                  {canVerifyDeposit && (
                    <form
                      action={manualUnlockQuoteGateAction}
                      className="pt-2 border-t border-slate-200"
                    >
                      <input type="hidden" name="leadId" value={lead.id} />
                      <button
                        type="submit"
                        className="w-full py-1.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-lg cursor-pointer"
                      >
                        Customer Approved Offline — Unlock Gate Manually
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  {/* Stripe $100 + 10% GST ($110) Advance Deposit Link & QR (30-min expiry, auto-verifies & confirms booking) */}
                  {paymentLinksEnabled && (
                    <StripePaymentQrCard
                      leadId={lead.id}
                      purpose="DEPOSIT"
                      defaultAmount={DEPOSIT_TOTAL_AUD}
                      title="Square Advance Deposit ($100 + 10% GST = A$110.00)"
                      subtitle="Generate a 30-minute Square link & QR code. Payment is verified automatically and confirms the booking."
                      customerEmail={lead.email}
                      customerPhone={lead.phone}
                      initialLink={
                        leadPaymentLinks[0]
                          ? {
                              id: leadPaymentLinks[0].id,
                              url: leadPaymentLinks[0].url,
                              amount: leadPaymentLinks[0].amount,
                              purpose: leadPaymentLinks[0].purpose,
                              status: leadPaymentLinks[0].status,
                              createdAt: leadPaymentLinks[0].createdAt,
                              expiresAt: getPaymentLinkExpiresAt(
                                leadPaymentLinks[0].createdAt
                              ),
                            }
                          : null
                      }
                    />
                  )}

                  {/* Step 1: Rep submits deposit proof */}
                  <form
                    action={submitDepositAction}
                    className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <input type="hidden" name="leadId" value={lead.id} />
                    <div className="text-xs font-semibold text-slate-800">
                      1. Submit Customer $100 Deposit Proof
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Deposit Amount ($)
                      </label>
                      <input
                        name="depositAmount"
                        type="number"
                        step="0.01"
                        min="100"
                        defaultValue={lead.depositAmount || 100}
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Square Payment Reference
                      </label>
                      <input
                        name="depositReference"
                        required
                        defaultValue={lead.depositReference || ""}
                        placeholder="SQ-123456"
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Mark Deposit Submitted (Pending Verification)
                    </button>
                  </form>

                  {/* Step 2: Authorized Verification -> Generates Job */}
                  {canVerifyDeposit ? (
                    <form
                      action={verifyDepositAndBookAction}
                      className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-3"
                    >
                      <input type="hidden" name="leadId" value={lead.id} />
                      <div className="text-xs font-bold text-emerald-900">
                        2. Verify Deposit & Generate Job (Authorized)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-emerald-900 mb-1">
                            Amount ($)
                          </label>
                          <input
                            name="depositAmount"
                            type="number"
                            step="0.01"
                            min="100"
                            defaultValue={lead.depositAmount || 100}
                            className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-emerald-900 mb-1">
                            Method
                          </label>
                          <select
                            name="method"
                            className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
                          >
                            <option value="ONLINE">Square (Online)</option>
                            <option value="CASH_TO_COMPANY">
                              Cash to Company
                            </option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-emerald-900 mb-1">
                          Verified Reference
                        </label>
                        <input
                          name="depositReference"
                          required
                          defaultValue={lead.depositReference || ""}
                          placeholder="SQ-123456"
                          className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-emerald-900 mb-1">
                            Job Date
                          </label>
                          <ModernDatePicker
                            name="scheduledDate"
                            mode="date"
                            required
                            defaultValue={
                              lead.preferredDate ||
                              new Date().toISOString().slice(0, 10)
                            }
                            className="py-1.5 border-emerald-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-emerald-900 mb-1">
                            Time
                          </label>
                          <input
                            name="scheduledTime"
                            type="time"
                            defaultValue="09:00"
                            className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Verify $100 Deposit & Confirm Booking
                      </button>
                    </form>
                  ) : (
                    <div className="p-3.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        Only Managers or Owners can verify deposits and move
                        leads to <strong>BOOKED</strong>.
                      </span>
                    </div>
                  )}

                  {/* Step 3: Manager Deposit Exception */}
                  {canApproveException && (
                    <form
                      action={approveDepositExceptionAndBookAction}
                      className="p-4 rounded-lg bg-indigo-50 border border-indigo-200 space-y-3"
                    >
                      <input type="hidden" name="leadId" value={lead.id} />
                      <div className="text-xs font-bold text-indigo-900">
                        Manager Exception: Book Without $100 Deposit
                      </div>
                      <textarea
                        name="reason"
                        required
                        rows={2}
                        placeholder="Reason for exception (e.g. repeat corporate client, Net-15 invoice)..."
                        className="w-full px-2.5 py-1.5 text-sm border border-indigo-300 rounded bg-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <ModernDatePicker
                          name="scheduledDate"
                          mode="date"
                          required
                          defaultValue={
                            lead.preferredDate ||
                            new Date().toISOString().slice(0, 10)
                          }
                          className="py-1.5 border-indigo-300"
                        />
                        <input
                          name="scheduledTime"
                          type="time"
                          defaultValue="09:00"
                          className="w-full px-2.5 py-1.5 text-sm border border-indigo-300 rounded bg-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Approve Exception & Book Job
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>

            {/* Delete Lead (Admin) or Request Deletion (Manager / Sales Rep) */}
            {(canDirectDelete || canRequestDelete) && (
              <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm space-y-3">
                <h2 className="text-sm font-bold text-rose-900">
                  {canDirectDelete
                    ? "Admin: Delete Lead"
                    : "Request Lead Deletion"}
                </h2>
                {canDirectDelete ? (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                      Permanently deletes {lead.id} and any linked job/activity
                      records (locked payment ledger rows are preserved).
                    </p>
                    <ConfirmDeleteFormButton
                      action={directDeleteRecordAction}
                      hiddenFields={{
                        entityType: "LEAD",
                        entityId: lead.id,
                        redirectAfter: "true",
                      }}
                      title={`Delete Lead ${lead.id}?`}
                      description={`This will permanently delete lead ${lead.id} (${lead.customerName}) and its linked activities/job records. This action cannot be undone.`}
                      confirmLabel="Yes, Delete Lead"
                      buttonLabel="Permanently Delete Lead"
                      className="w-full py-2 px-4 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    />
                  </div>
                ) : (
                  <form action={requestDeletionAction} className="space-y-2.5">
                    <input type="hidden" name="entityType" value="LEAD" />
                    <input type="hidden" name="entityId" value={lead.id} />
                    <input
                      type="hidden"
                      name="entityLabel"
                      value={`${lead.id} — ${lead.customerName}`}
                    />
                    <p className="text-xs text-slate-500">
                      Send a deletion request to{" "}
                      {user.groups.includes("MANAGER")
                        ? "the Owner"
                        : "a Manager or Owner"}
                      .
                    </p>
                    <input
                      name="reason"
                      required
                      placeholder="Reason for deletion (e.g. duplicate entry, spam)..."
                      className="w-full px-3 py-1.5 text-xs border border-rose-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Submit Delete Request
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
