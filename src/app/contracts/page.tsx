import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { contracts, userGroups, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getAppBaseUrl } from "@/lib/app-url";
import { AppShell } from "@/components/AppShell";
import { SendContractForm } from "@/components/SendContractForm";
import { ContractRowActions } from "@/components/ContractRowActions";
import { ContractsAutoSync } from "@/components/ContractsAutoSync";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  formatPayStructure,
  getContractTemplate,
  getDefaultRoleScheduleForGroups,
} from "@/lib/contract-template";
import { FileSignature, Send } from "lucide-react";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: "Pending",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
  },
  SIGNED: {
    label: "Signed",
    cls: "bg-sky-100 text-sky-800 border-sky-200",
  },
  IMPORTED: {
    label: "Imported to Staff",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export default async function ContractsPage() {
  const user = await requirePagePermission("contracts:manage");
  const canDelete = hasPermission(user, "records:delete");
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const [allContracts, allUsers, allUserGroupRows, baseUrl] = await Promise.all([
    db.select().from(contracts).orderBy(desc(contracts.createdAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        staffCode: users.staffCode,
        shift: users.shift,
      })
      .from(users),
    db
      .select({ userId: userGroups.userId, groupId: userGroups.groupId })
      .from(userGroups),
    getAppBaseUrl(),
  ]);

  const devUserIds = new Set(
    allUserGroupRows
      .filter((g) => g.groupId === "DEVELOPER")
      .map((g) => g.userId)
  );
  const userGroupsMap = new Map<string, string[]>();
  for (const r of allUserGroupRows) {
    const arr = userGroupsMap.get(r.userId) || [];
    arr.push(r.groupId);
    userGroupsMap.set(r.userId, arr);
  }
  const userShiftMap = new Map(allUsers.map((u) => [u.id, u.shift]));
  const getRoleDefaultsForContract = (c: (typeof allContracts)[number]) => {
    if (c.status !== "IMPORTED" || !c.importedUserId || c.templateType === "ROLE_AGREEMENT") {
      return null;
    }
    const groups = userGroupsMap.get(c.importedUserId) || [];
    const shift = userShiftMap.get(c.importedUserId) || "ANY";
    const d = getDefaultRoleScheduleForGroups(groups, shift);
    return {
      assignedRole: d.assignedRole,
      reportingTo: d.reportingTo,
      selectedShift: d.selectedShift,
      agreedCompensation:
        c.payRate > 0
          ? formatPayStructure(c.payType, c.payRate)
          : "As agreed in writing with Director",
      dutiesKpis: d.dutiesKpis,
      startDate: c.startDate || new Date().toISOString().slice(0, 10),
    };
  };
  const userMap = new Map(
    allUsers.map((u) => [
      u.id,
      devUserIds.has(u.id)
        ? "Management"
        : u.staffCode
          ? `${u.name} (${u.staffCode})`
          : u.name,
    ])
  );

  const pendingCount = allContracts.filter((c) => c.status === "PENDING").length;
  const signedCount = allContracts.filter((c) => c.status === "SIGNED").length;
  const importedCount = allContracts.filter(
    (c) => c.status === "IMPORTED"
  ).length;

  return (
    <AppShell user={user} activePath="/contracts">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileSignature className="w-6 h-6 text-[#0a6c7a]" />
            Contracts &amp; Staff Onboarding
          </h1>
          <p className="text-sm text-slate-500">
            Send Sole Trader / Subcontractor Agreements via email, collect
            digital signatures, download signed PDFs, and import signed
            contractors directly into CRM Staff.
          </p>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Total Contracts
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {allContracts.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Pending</div>
            <div className="text-2xl font-bold text-amber-600 mt-1">
              {pendingCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Signed (Ready to Import)
            </div>
            <div className="text-2xl font-bold text-[#0a6c7a] mt-1">
              {signedCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">
              Imported to Staff
            </div>
            <div className="text-2xl font-bold text-emerald-600 mt-1">
              {importedCount}
            </div>
          </div>
        </div>

        {/* Send a New Contract */}
        <details
          className="bg-white border border-slate-200 rounded-2xl shadow-xs"
          open
        >
          <summary className="px-5 py-4 cursor-pointer flex items-center gap-2 text-sm font-bold text-slate-900 select-none">
            <Send className="w-4 h-4 text-[#0a6c7a]" />
            Send a New Contractor Agreement
          </summary>
          <SendContractForm />
        </details>

        {/* Contracts List */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">
              Sent Contracts ({allContracts.length})
              <span className="ml-2 text-[11px] font-medium text-slate-400">
                Synced across Sales, Manager, Admin &amp; Developer
              </span>
            </div>
            <ContractsAutoSync />
          </div>

          {allContracts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No contracts sent yet. Use the form above to email your first
              digital contractor agreement.
            </div>
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {allContracts.map((c) => {
                  const badge = STATUS_BADGE[c.status] || STATUS_BADGE.PENDING;
                  const contractUrl = `${baseUrl}/contract/${c.token}`;
                  return (
                    <div key={c.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                              {c.id}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                              {getContractTemplate(c.templateType).shortLabel}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {c.recipientName || "Awaiting Contractor Details"}
                          </div>
                          <div className="text-xs text-slate-500">
                            {c.recipientEmail}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 space-y-0.5">
                        <div>
                          <strong>{c.roleTitle}</strong> &bull;{" "}
                          {formatPayStructure(c.payType, c.payRate)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Sent by{" "}
                          <strong className="text-slate-600">
                            {userMap.get(c.sentById) || c.sentById}
                          </strong>{" "}
                          &bull; {formatDateTime(c.createdAt)}
                          {c.signedAt
                            ? ` • Signed: ${formatDateTime(c.signedAt)}`
                            : ""}
                        </div>
                      </div>
                      <ContractRowActions
                        contractId={c.id}
                        contractUrl={contractUrl}
                        status={c.status}
                        templateType={c.templateType}
                        canDelete={canDelete}
                        roleAgreementDefaults={getRoleDefaultsForContract(c)}
                        importedUserLabel={
                          c.importedUserId
                            ? userMap.get(c.importedUserId) || c.importedUserId
                            : null
                        }
                      />
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md and up) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Contract &amp; Recipient</th>
                      <th className="px-4 py-3">Role &amp; Rate</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Sent / Signed</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allContracts.map((c) => {
                      const badge =
                        STATUS_BADGE[c.status] || STATUS_BADGE.PENDING;
                      const contractUrl = `${baseUrl}/contract/${c.token}`;
                      return (
                        <tr key={c.id} className="align-top hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-[#0a6c7a]">
                                {c.id}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                                {getContractTemplate(c.templateType).shortLabel}
                              </span>
                            </div>
                            <div className="font-semibold text-slate-900">
                              {c.recipientName || "Awaiting Contractor Details"}
                            </div>
                            <div className="text-xs text-slate-500">
                              {c.recipientEmail}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            <div className="font-semibold">{c.roleTitle}</div>
                            <div className="text-slate-500">
                              {formatPayStructure(c.payType, c.payRate)}
                            </div>
                            {c.startDate && (
                              <div className="text-[11px] text-slate-400">
                                Start: {c.startDate}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            <div>
                              Sent by{" "}
                              <strong className="text-slate-700">
                                {userMap.get(c.sentById) || c.sentById}
                              </strong>
                            </div>
                            <div>Sent: {formatDateTime(c.createdAt)}</div>
                            <div>
                              Signed:{" "}
                              {c.signedAt ? formatDateTime(c.signedAt) : "—"}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <ContractRowActions
                              contractId={c.id}
                              contractUrl={contractUrl}
                              status={c.status}
                              templateType={c.templateType}
                              canDelete={canDelete}
                              roleAgreementDefaults={getRoleDefaultsForContract(c)}
                              importedUserLabel={
                                c.importedUserId
                                  ? userMap.get(c.importedUserId) ||
                                    c.importedUserId
                                  : null
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
