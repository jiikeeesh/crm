import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { contracts, userGroups, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { getContractTemplatePermission, hasPermission } from "@/lib/rbac";
import { getAppBaseUrl } from "@/lib/app-url";
import { AppShell } from "@/components/AppShell";
import { SendContractForm } from "@/components/SendContractForm";
import {
  ContractsDirectoryCards,
  type ContractCardItem,
} from "@/components/ContractsDirectoryCards";
import { ContractsAutoSync } from "@/components/ContractsAutoSync";
import { getDateTimeFormatter } from "@/lib/timezone";
import {
  formatPayStructure,
  getContractTemplate,
  getDefaultRoleScheduleForGroups,
  type ContractTemplateId,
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
  const canSendRoleAgreement = hasPermission(user, "contracts:role_agreement");
  const db = await getDb();
  await ensureSeeded(db);
  const formatDateTime = await getDateTimeFormatter();

  const allowedTemplates: ContractTemplateId[] = [];
  if (hasPermission(user, "contracts:standard"))
    allowedTemplates.push("STANDARD");
  if (hasPermission(user, "contracts:comprehensive"))
    allowedTemplates.push("COMPREHENSIVE");
  if (hasPermission(user, "contracts:remote_nepal"))
    allowedTemplates.push("REMOTE_NEPAL");
  if (canSendRoleAgreement) allowedTemplates.push("ROLE_AGREEMENT");

  const [rawContracts, allUsers, allUserGroupRows, baseUrl] = await Promise.all([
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

  // Filter contracts strictly by each contract template's RBAC permission
  const allContracts = rawContracts.filter((c) =>
    hasPermission(user, getContractTemplatePermission(c.templateType))
  );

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

  const getRoleDefaultsForContract = (c: (typeof allContracts)[number]) => {
    if (
      !canSendRoleAgreement ||
      c.status !== "IMPORTED" ||
      !c.importedUserId ||
      c.templateType === "ROLE_AGREEMENT"
    ) {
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

  const cardItems: ContractCardItem[] = allContracts.map((c) => {
    const badge = STATUS_BADGE[c.status] || STATUS_BADGE.PENDING;
    const tpl = getContractTemplate(c.templateType);
    return {
      id: c.id,
      templateType: c.templateType,
      templateShortLabel: tpl.shortLabel,
      templateLabel: tpl.label,
      recipientName: c.recipientName || "",
      recipientEmail: c.recipientEmail,
      roleTitle: c.roleTitle,
      paySummary: formatPayStructure(c.payType, c.payRate),
      startDate: c.startDate,
      status: c.status,
      statusLabel: badge.label,
      statusCls: badge.cls,
      sentByLabel: userMap.get(c.sentById) || c.sentById,
      sentAtFormatted: formatDateTime(c.createdAt),
      signedAtFormatted: c.signedAt ? formatDateTime(c.signedAt) : null,
      contractUrl: `${baseUrl}/contract/${c.token}`,
      importedUserLabel: c.importedUserId
        ? userMap.get(c.importedUserId) || c.importedUserId
        : null,
      roleAgreementDefaults: getRoleDefaultsForContract(c),
    };
  });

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
            Send digital agreements via email, collect e-signatures, download
            signed PDFs, and import signed team members into CRM Staff.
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
          <SendContractForm allowedTemplates={allowedTemplates} />
        </details>

        {/* Contracts Directory (Card Grid matching Approvals & Roles) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">
              Sent Contracts ({allContracts.length})
              <span className="ml-2 text-[11px] font-medium text-slate-400">
                Filtered by your role&apos;s contract permissions
              </span>
            </div>
            <ContractsAutoSync />
          </div>

          <ContractsDirectoryCards
            contracts={cardItems}
            canDelete={canDelete}
          />
        </div>
      </div>
    </AppShell>
  );
}
