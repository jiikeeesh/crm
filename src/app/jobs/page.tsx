import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { cleaners, jobs, leads } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import {
  formatCurrency,
  formatDateTime,
  JOB_STATUS_COLORS,
  PAYMENT_STATUS_COLORS,
} from "@/lib/format";
import { Bell, AlertCircle } from "lucide-react";

export default async function JobsPage() {
  const user = await requirePagePermission("jobs:read");
  const db = await getDb();
  await ensureSeeded(db);

  const [allJobs, allLeads, allCleaners] = await Promise.all([
    db.select().from(jobs).orderBy(desc(jobs.updatedAt)),
    db.select().from(leads),
    db.select().from(cleaners),
  ]);

  const leadMap = new Map(allLeads.map((l) => [l.id, l]));
  const cleanerMap = new Map(allCleaners.map((c) => [c.id, c]));

  return (
    <AppShell user={user} activePath="/jobs">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Job Board & Dispatch
          </h1>
          <p className="text-sm text-slate-500">
            Confirmed bookings only (generated after $100 deposit verification
            or manager exception). Assign cleaners, track lifecycle, and log
            manual notifications.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Job ID</th>
                <th className="px-4 py-3">Customer & Lead</th>
                <th className="px-4 py-3">Schedule & Service</th>
                <th className="px-4 py-3">Assigned Cleaner</th>
                <th className="px-4 py-3">Job Lifecycle</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allJobs.map((job) => {
                const lead = leadMap.get(job.leadId);
                const cleaner = job.cleanerId
                  ? cleanerMap.get(job.cleanerId)
                  : null;
                return (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                      <Link href={`/jobs/${job.id}`} className="hover:underline">
                        {job.id}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {lead?.customerName || "Unknown"}
                      </div>
                      <Link
                        href={`/leads/${job.leadId}`}
                        className="text-xs font-mono text-slate-500 hover:text-indigo-600"
                      >
                        {job.leadId}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {job.scheduledDate} {job.scheduledTime || ""}
                      </div>
                      <div className="text-xs text-slate-500">
                        {job.serviceType} • {job.serviceAddress}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {cleaner ? (
                        <div>
                          <div className="font-medium text-slate-900">
                            {cleaner.name}
                          </div>
                          {job.cleanerNotifiedAt ? (
                            <div className="text-[11px] text-emerald-700 flex items-center gap-1">
                              <Bell className="w-3 h-3" />
                              Notified ({job.cleanerNotificationChannel}) •{" "}
                              {formatDateTime(job.cleanerNotifiedAt)}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-700">
                              Not yet notified
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                          <AlertCircle className="w-3 h-3" />
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          JOB_STATUS_COLORS[job.status] || ""
                        }`}
                      >
                        {job.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          PAYMENT_STATUS_COLORS[job.paymentStatus] || ""
                        }`}
                      >
                        {job.paymentStatus.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatCurrency(job.totalAmount)}
                    </td>
                  </tr>
                );
              })}
              {allJobs.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No confirmed jobs yet. Verify a $100 deposit on a lead to
                    generate a job.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
