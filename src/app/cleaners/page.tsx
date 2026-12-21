import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { cleaners, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AppShell } from "@/components/AppShell";
import {
  createCleanerAction,
  deleteCleanerAction,
  toggleCleanerActiveAction,
  updateCleanerRateAction,
} from "@/actions/cleaners";
import { formatCurrency } from "@/lib/format";
import {
  Plus,
  Phone,
  MapPin,
  Calendar,
  Trash2,
  Sparkles,
  ClipboardCheck,
} from "lucide-react";

export default async function CleanersPage() {
  const user = await requirePagePermission("cleaners:read");
  const canManage = hasPermission(user, "cleaners:manage");
  const canDelete = hasPermission(user, "records:delete");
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
          {canManage && (
            <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 shadow-xs shrink-0 self-start sm:self-center">
              <Link
                href="/cleaners"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a] text-white text-xs font-semibold whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Directory
              </Link>
              <Link
                href="/cleaner"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-semibold transition whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                Cleaner Portal
              </Link>
            </div>
          )}
        </div>

        {canManage && (
          <details className="bg-white border border-slate-200 rounded-xl shadow-sm">
            <summary className="px-5 py-3.5 cursor-pointer flex items-center gap-2 text-sm font-semibold text-slate-900 select-none">
              <Plus className="w-4 h-4 text-indigo-600" />
              Add Cleaner Profile (auto-assigns CLN-ID)
            </summary>
            <form
              action={createCleanerAction}
              className="p-5 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Full Name *
                </label>
                <input
                  name="name"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Phone *
                </label>
                <input
                  name="phone"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email
                </label>
                <input
                  name="email"
                  type="email"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Service Areas *
                </label>
                <input
                  name="serviceAreas"
                  required
                  placeholder="Downtown, Midtown, Westside"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Availability *
                </label>
                <input
                  name="availability"
                  required
                  placeholder="Mon-Sat 8:00 AM - 6:00 PM"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Agreed Rate *
                  </label>
                  <input
                    name="agreedRate"
                    type="number"
                    step="0.01"
                    required
                    defaultValue="140"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Rate Type
                  </label>
                  <select
                    name="rateType"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="FLAT">Flat ($)</option>
                    <option value="HOURLY">Hourly ($/hr)</option>
                    <option value="PERCENTAGE">Split (%)</option>
                  </select>
                </div>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Notes
                </label>
                <input
                  name="notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-3 flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Save Cleaner
                </button>
              </div>
            </form>
          </details>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {allCleaners.map((cln) => {
            const linkedUser = cln.userId ? userById.get(cln.userId) : undefined;
            const isAccountInactive =
              !cln.isActive || (linkedUser ? !linkedUser.isActive : false);
            const needsPasswordChange =
              !isAccountInactive && Boolean(linkedUser?.mustChangePassword);

            const statusBadgeClass = isAccountInactive
              ? "bg-slate-200 text-slate-600"
              : needsPasswordChange
                ? "bg-amber-100 text-amber-800 border border-amber-200"
                : "bg-emerald-100 text-emerald-800";

            const statusLabel = isAccountInactive
              ? "Inactive"
              : needsPasswordChange
                ? "Password Need to Change"
                : "Active";

            return (
            <div
              key={cln.id}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-indigo-700">
                    {cln.id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusBadgeClass}`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1">
                  {cln.name}
                </h2>
                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{cln.phone}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>{cln.serviceAreas}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{cln.availability}</span>
                  </div>
                </div>
                {cln.notes && (
                  <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
                    {cln.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-slate-900">
                    {cln.rateType === "PERCENTAGE"
                      ? `${cln.agreedRate}% split`
                      : cln.rateType === "HOURLY"
                        ? `${formatCurrency(cln.agreedRate)}/hr`
                        : `${formatCurrency(cln.agreedRate)} flat`}
                  </div>
                  <div className="flex items-center gap-3">
                    {canManage && (
                      <form action={toggleCleanerActiveAction}>
                        <input type="hidden" name="cleanerId" value={cln.id} />
                        <button
                          type="submit"
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                        >
                          {cln.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                      </form>
                    )}
                    {canDelete && (
                      <form action={deleteCleanerAction}>
                        <input type="hidden" name="cleanerId" value={cln.id} />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </form>
                    )}
                  </div>
                </div>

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
                      <input type="hidden" name="cleanerId" value={cln.id} />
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
                            <option value="FLAT">Flat ($)</option>
                            <option value="HOURLY">Hourly ($/hr)</option>
                            <option value="PERCENTAGE">Split (%)</option>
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
          })}
        </div>
      </div>
    </AppShell>
  );
}
