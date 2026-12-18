import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import {
  integrationSettings,
  jobs,
  leadActivities,
  leads,
  paymentLinks,
  userGroups,
  users,
} from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  addLeadActivityAction,
  approveDepositExceptionAndBookAction,
  submitDepositAction,
  updateLeadAction,
  verifyDepositAndBookAction,
} from "@/actions/leads";
import {
  directDeleteRecordAction,
  requestDeletionAction,
} from "@/actions/deletions";
import { createPaymentLinkAction } from "@/actions/integrations";
import {
  DEPOSIT_STATUS_COLORS,
  formatCurrency,
  LEAD_STATUS_COLORS,
} from "@/lib/format";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  getAllowedShiftOptions,
  getShiftRoutingHint,
} from "@/lib/shift-handoff";
import {
  DEFAULT_LEAD_SOURCES,
  getLeadSourceBadgeClass,
} from "@/lib/lead-sources";
import {
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Briefcase,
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
    db.select().from(integrationSettings).limit(1),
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

  const paymentCfg = integrationRows[0];
  const paymentLinksEnabled = Boolean(
    paymentCfg?.paymentProviderApproved &&
      paymentCfg.paymentProvider !== "NONE"
  );

  const lead = leadRows[0];
  if (!lead) notFound();

  const linkedJob = linkedJobs[0] || null;
  const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
  const canVerifyDeposit = hasPermission(user, "deposit:verify");
  const canApproveException = hasPermission(user, "deposit:exception");
  const canDirectDelete = hasPermission(user, "records:delete");
  const canRequestDelete = hasPermission(user, "delete:request_lead");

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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 columns: Lead Details + Shared Activity Timeline */}
          <div className="lg:col-span-2 space-y-6">
            {/* Lead Management & Attribution Form */}
            <form
              action={updateLeadAction}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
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

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Quoted Amount ($)
                  </label>
                  <input
                    name="quotedAmount"
                    type="number"
                    step="0.01"
                    defaultValue={lead.quotedAmount}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Preferred Date
                  </label>
                  <input
                    name="preferredDate"
                    type="date"
                    defaultValue={lead.preferredDate || ""}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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

            {/* Shared Shift Activity & Follow-up Timeline */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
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
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="SMS">SMS</option>
                    <option value="EMAIL">Email</option>
                    <option value="FOLLOW_UP">Follow-Up</option>
                    <option value="NOTE">Internal Note</option>
                  </select>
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
                  <input
                    name="nextFollowUpAt"
                    type="datetime-local"
                    title="Set Next Follow-Up"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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

          {/* Right Column: $100 Deposit Verification & Booking Gate */}
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  $100 Advance Deposit Gate
                </h2>
                <span className="text-xs font-semibold text-slate-500">
                  Quote: {formatCurrency(lead.quotedAmount)}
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
              ) : (
                <>
                  {/* Optional: Generate $100 Deposit Payment Link & Send via SMS/WhatsApp */}
                  {paymentLinksEnabled && (
                    <div className="p-4 rounded-lg bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                      <div className="text-xs font-bold text-indigo-950">
                        Generate $100 Deposit Link ({paymentCfg?.paymentProvider})
                      </div>
                      <form action={createPaymentLinkAction} className="space-y-2">
                        <input type="hidden" name="leadId" value={lead.id} />
                        <input type="hidden" name="purpose" value="DEPOSIT" />
                        <input type="hidden" name="amount" value="100" />
                        <div className="space-y-1.5 text-xs text-slate-700">
                          <div className="font-medium text-slate-600">
                            Send to customer via (tick 1, 2, or all 3):
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                name="sendChannels"
                                value="EMAIL"
                                defaultChecked={Boolean(lead.email)}
                                disabled={!lead.email}
                              />
                              <span
                                className={
                                  !lead.email ? "text-slate-400" : "font-medium"
                                }
                              >
                                Email{!lead.email ? " (no email)" : ""}
                              </span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                name="sendChannels"
                                value="WHATSAPP"
                                defaultChecked={!lead.email}
                              />
                              <span className="font-medium">WhatsApp</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                name="sendChannels"
                                value="SMS"
                              />
                              <span className="font-medium">SMS / Carrier</span>
                            </label>
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="w-full py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Generate &amp; Send $100 Payment Link
                        </button>
                      </form>
                      {leadPaymentLinks.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {leadPaymentLinks.map((pl) => (
                            <div
                              key={pl.id}
                              className="p-2.5 rounded bg-white border border-indigo-100 text-[11px] space-y-1.5"
                            >
                              <div className="flex justify-between font-semibold">
                                <span className="font-mono text-[#0a6c7a]">
                                  {pl.id} ({pl.provider})
                                </span>
                                <span className="text-emerald-700">
                                  {pl.status}
                                </span>
                              </div>
                              <div className="text-slate-600 break-all">
                                {pl.url}
                              </div>
                              <details className="pt-1 border-t border-slate-100">
                                <summary className="text-[11px] font-semibold text-[#0a6c7a] cursor-pointer select-none">
                                  View Ready-to-Send Email Template
                                </summary>
                                <pre className="mt-1.5 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-sans select-all">
{`Subject: Action Required: A$${pl.amount.toFixed(2)} Advance Deposit to Confirm Your Booking (${lead.id}) — Squeaky Kleaners

Hi ${lead.customerName},

Thank you for choosing Squeaky Kleaners! To lock in your booking, please complete your A$${pl.amount.toFixed(2)} advance deposit using the details below.

Booking / Lead Ref: ${lead.id}
Payment Ref: ${pl.id}
Service: ${lead.serviceType}
Address: ${lead.address}
Total Quote: A$${lead.quotedAmount.toFixed(2)}
Amount Due Now: A$${pl.amount.toFixed(2)}

Payment Details: ${pl.url}

Once paid, please reply to this email with your payment reference or receipt screenshot so our team can verify and confirm your booking right away.

Warm regards,
Squeaky Kleaners Team
sales@squeakykleaners.com.au`}
                                </pre>
                              </details>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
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
                        Payment Reference (Zelle / Stripe / Venmo)
                      </label>
                      <input
                        name="depositReference"
                        required
                        defaultValue={lead.depositReference || ""}
                        placeholder="ZELLE-123456"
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
                            <option value="ONLINE">Online</option>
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
                          placeholder="ZELLE-123456"
                          className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-emerald-900 mb-1">
                            Job Date
                          </label>
                          <input
                            name="scheduledDate"
                            type="date"
                            required
                            defaultValue={
                              lead.preferredDate ||
                              new Date().toISOString().slice(0, 10)
                            }
                            className="w-full px-2.5 py-1.5 text-sm border border-emerald-300 rounded bg-white"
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
                        <input
                          name="scheduledDate"
                          type="date"
                          required
                          defaultValue={
                            lead.preferredDate ||
                            new Date().toISOString().slice(0, 10)
                          }
                          className="w-full px-2.5 py-1.5 text-sm border border-indigo-300 rounded bg-white"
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
                  <form action={directDeleteRecordAction} className="space-y-2">
                    <input type="hidden" name="entityType" value="LEAD" />
                    <input type="hidden" name="entityId" value={lead.id} />
                    <input type="hidden" name="redirectAfter" value="true" />
                    <p className="text-xs text-slate-500">
                      Permanently deletes {lead.id} and any linked job/activity
                      records (locked payment ledger rows are preserved).
                    </p>
                    <button
                      type="submit"
                      className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Permanently Delete Lead
                    </button>
                  </form>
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
