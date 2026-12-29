import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { cleaners, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import { AddCleanerModalButton } from "@/components/AddCleanerModalButton";
import { ConfirmDeleteFormButton } from "@/components/ConfirmDeleteFormButton";
import {
  deleteCleanerAction,
  toggleCleanerActiveAction,
  updateCleanerProfileAction,
  updateCleanerRateAction,
} from "@/actions/cleaners";
import { formatCurrency } from "@/lib/format";
import {
  Phone,
  Mail,
  MapPin,
  Calendar,
  Briefcase,
  FileBadge2,
  Trash2,
  Sparkles,
  ClipboardCheck,
} from "lucide-react";

export default async function CleanersPage() {
  const user = await requirePagePermission("cleaners:read");
  const canManage = hasPermission(user, "cleaners:manage");
  const canDelete = hasPermission(user, "records:delete");
  const canEditProfile = hasPermission(user, "cleaners:edit_profile");
  const canEditRate = hasPermission(user, "cleaners:edit_rate");
  const db = await getDb();
  await ensureSeeded(db);

  const [allCleaners, allUsers] = await Promise.all([
    db
      .select()
      .from(cleaners)
      .orderBy(desc(cleaners.isActive), cleaners.id),
    db
      .select({
        id: users.id,
        isActive: users.isActive,
        mustChangePassword: users.mustChangePassword,
      })
      .from(users),
  ]);

  const userById = new Map(allUsers.map((u) => [u.id, u]));

  const classified = allCleaners.map((cln) => {
    const linkedUser = cln.userId ? userById.get(cln.userId) : undefined;
    const isAccountInactive =
      !cln.isActive || (linkedUser ? !linkedUser.isActive : false);
    const needsPasswordChange =
      !isAccountInactive && Boolean(linkedUser?.mustChangePassword);
    return { cln, isAccountInactive, needsPasswordChange };
  });

  const activeCount = classified.filter(
    (x) => !x.isAccountInactive && !x.needsPasswordChange
  ).length;
  const pendingPwCount = classified.filter((x) => x.needsPasswordChange).length;
  const inactiveCount = classified.filter((x) => x.isAccountInactive).length;

  return (
    <AppShell user={user} activePath="/cleaners">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-[#0a6c7a] shrink-0" />
              Cleaners
            </h1>
            <p className="text-sm text-slate-500">
              Contractor profiles, service areas, availability, agreed payout
              rates, and Cleaner Portal access.
            </p>
          </div>
          {canManage && <AddCleanerModalButton />}
        </div>

        {/* Unified Pill Tab Switcher (identical placement on Directory & Cleaner Portal) */}
        {canManage && (
          <div className="max-w-full overflow-x-auto no-scrollbar pb-0.5">
            <div className="inline-flex flex-nowrap items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-xs">
              <Link
                href="/cleaners"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0a6c7a] text-white text-xs sm:text-sm font-semibold shadow-xs transition whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                Directory
              </Link>
              <Link
                href="/cleaner"
                prefetch={true}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                Portal
              </Link>
            </div>
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 crm-stagger">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Total Cleaners
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {allCleaners.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Active</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              {activeCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Password Pending
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1">
              {pendingPwCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Inactive</div>
            <div className="text-2xl font-bold text-slate-500 mt-1">
              {inactiveCount}
            </div>
          </div>
        </div>

        {/* Cleaners Card Grid */}
        {classified.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-400">
            No cleaner profiles yet. Click <strong>Add New Cleaner</strong> above
            to add your first contractor.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 crm-stagger">
            {classified.map(
              ({ cln, isAccountInactive, needsPasswordChange }) => {
                const statusBadgeClass = isAccountInactive
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : needsPasswordChange
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-emerald-50 text-emerald-800 border-emerald-200";

                const statusLabel = isAccountInactive
                  ? "Inactive"
                  : needsPasswordChange
                    ? "Password Need to Change"
                    : "Active";

                return (
                  <div
                    key={cln.id}
                    className="bg-white border border-slate-200 hover:border-[#0a6c7a]/40 hover:shadow-md rounded-2xl p-5 shadow-xs flex flex-col justify-between crm-card-lift"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                          {cln.id}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeClass}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 mt-1.5 truncate">
                        {cln.name}
                      </h2>
                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <a
                            href={`tel:${cln.phone}`}
                            className="hover:text-[#0a6c7a] font-medium"
                          >
                            {cln.phone}
                          </a>
                        </div>
                        {cln.email && (
                          <div className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <a
                              href={`mailto:${cln.email}`}
                              className="hover:text-[#0a6c7a] truncate"
                            >
                              {cln.email}
                            </a>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{cln.serviceAreas}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{cln.availability}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <FileBadge2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">
                            ABN:{" "}
                            <strong
                              className={
                                cln.abnStatus === "REGISTERED"
                                  ? "text-emerald-700"
                                  : cln.abnStatus === "PENDING"
                                    ? "text-amber-700"
                                    : "text-slate-500"
                              }
                            >
                              {cln.abnStatus === "REGISTERED"
                                ? "Registered"
                                : cln.abnStatus === "PENDING"
                                  ? "Pending"
                                  : "Not Registered"}
                            </strong>
                            {cln.abnNumber ? ` (${cln.abnNumber})` : ""}
                          </span>
                        </div>
                        {cln.cleaningExperience && (
                          <div className="flex items-start gap-2">
                            <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">
                              {cln.cleaningExperience}
                            </span>
                          </div>
                        )}
                      </div>
                      {cln.notes && (
                        <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100 line-clamp-3">
                          {cln.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-extrabold text-[#07222b]">
                          {cln.rateType === "PERCENTAGE"
                            ? `${cln.agreedRate}% split`
                            : cln.rateType === "HOURLY"
                              ? `${formatCurrency(cln.agreedRate)}/hr`
                              : `${formatCurrency(cln.agreedRate)} flat`}
                        </div>
                        <div className="flex items-center gap-3">
                          {canManage && (
                            <form action={toggleCleanerActiveAction}>
                              <input
                                type="hidden"
                                name="cleanerId"
                                value={cln.id}
                              />
                              <button
                                type="submit"
                                className="text-xs font-semibold text-slate-600 hover:text-[#0a6c7a] cursor-pointer"
                              >
                                {cln.isActive ? "Deactivate" : "Reactivate"}
                              </button>
                            </form>
                          )}
                          {canDelete && (
                            <ConfirmDeleteFormButton
                              action={deleteCleanerAction}
                              hiddenFields={{ cleanerId: cln.id }}
                              title={`Delete Cleaner "${cln.name}"?`}
                              description={`This will permanently remove cleaner profile ${cln.id} (${cln.name}) from the dispatch directory.`}
                              confirmLabel="Yes, Delete Cleaner"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </ConfirmDeleteFormButton>
                          )}
                        </div>
                      </div>

                      {canEditProfile && (
                        <details
                          key={`profile-${cln.id}-${cln.availability}-${cln.abnStatus}-${cln.abnNumber || ""}`}
                          className="group"
                        >
                          <summary className="text-xs font-semibold text-[#0a6c7a] hover:underline cursor-pointer select-none">
                            Edit Details (Availability, ABN, Experience &amp; Notes)
                          </summary>
                          <form
                            action={updateCleanerProfileAction}
                            className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                          >
                            <input
                              type="hidden"
                              name="cleanerId"
                              value={cln.id}
                            />
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Availability (Days &amp; Working Hours / Shifts) *
                              </label>
                              <input
                                name="availability"
                                required
                                defaultValue={cln.availability}
                                placeholder="e.g. Mon–Sat 8am–5pm (AM/PM)"
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  ABN Registration Status
                                </label>
                                <select
                                  name="abnStatus"
                                  defaultValue={cln.abnStatus || "NOT_REGISTERED"}
                                  className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="REGISTERED">Registered</option>
                                  <option value="PENDING">Pending</option>
                                  <option value="NOT_REGISTERED">Not Registered</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  ABN Number
                                </label>
                                <input
                                  name="abnNumber"
                                  defaultValue={cln.abnNumber || ""}
                                  placeholder="XX XXX XXX XXX"
                                  className="w-full h-9 px-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Phone *
                                </label>
                                <input
                                  name="phone"
                                  required
                                  defaultValue={cln.phone}
                                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Email
                                </label>
                                <input
                                  name="email"
                                  type="email"
                                  defaultValue={cln.email || ""}
                                  placeholder="cleaner@email.com"
                                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Service Areas
                              </label>
                              <input
                                name="serviceAreas"
                                defaultValue={cln.serviceAreas}
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Cleaning Experience (Commercial, Strata, End-of-Lease, etc.)
                              </label>
                              <input
                                name="cleaningExperience"
                                defaultValue={cln.cleaningExperience || ""}
                                placeholder="e.g. End-of-Lease, Commercial, Strata, Carpet Steam"
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Other Relevant Info / Notes
                              </label>
                              <textarea
                                name="notes"
                                rows={2}
                                defaultValue={cln.notes || ""}
                                placeholder="Equipment, vehicle, preferences, or notes..."
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <button
                              type="submit"
                              className="w-full py-2 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold rounded-lg cursor-pointer"
                            >
                              Save Cleaner Details
                            </button>
                          </form>
                        </details>
                      )}

                      {canEditRate && (
                        <details
                          key={`rate-${cln.id}-${cln.agreedRate}-${cln.rateType}`}
                          className="group"
                        >
                          <summary className="text-xs font-semibold text-[#0a6c7a] hover:underline cursor-pointer select-none">
                            Edit Rate &amp; Split
                          </summary>
                          <form
                            action={updateCleanerRateAction}
                            className="mt-2 p-3 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-2"
                          >
                            <input
                              type="hidden"
                              name="cleanerId"
                              value={cln.id}
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Rate / %
                                </label>
                                <input
                                  name="agreedRate"
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  required
                                  defaultValue={cln.agreedRate}
                                  className="w-full h-9 px-2.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Rate Type
                                </label>
                                <select
                                  name="rateType"
                                  defaultValue={cln.rateType}
                                  className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="PERCENTAGE">Split (%)</option>
                                  <option value="FLAT">Flat (A$)</option>
                                  <option value="HOURLY">Hourly (A$/hr)</option>
                                </select>
                              </div>
                            </div>
                            <button
                              type="submit"
                              className="w-full py-1.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold rounded-lg cursor-pointer"
                            >
                              Save Rate
                            </button>
                          </form>
                        </details>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
