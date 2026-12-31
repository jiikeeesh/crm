import Link from "next/link";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { contracts, userGroups, users } from "@/db/schema";
import { requirePagePermission } from "@/lib/auth";
import { getContractTemplatePermission, hasPermission } from "@/lib/rbac";
import { getAppBaseUrl } from "@/lib/app-url";
import { expireStaleContracts } from "@/lib/contract-expiry";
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
  type ContractTemplateId,
} from "@/lib/contract-template";
import { Award, FileSignature, FileSpreadsheet, FileText, Send, ShieldCheck, Wallet } from "lucide-react";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: "Pending",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
  },
  INACTIVE: {
    label: "Inactive (Expired)",
    cls: "bg-rose-50 text-rose-700 border-rose-200",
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
  const canViewFinance = hasPermission(user, "finance:view");
  const canViewRecords = hasPermission(user, "finance:records");
  const canManageCommissions = hasPermission(user, "commissions:manage");
  const canViewAudit = hasPermission(user, "audit:read");
  const db = await getDb();
  await ensureSeeded(db);
  await expireStaleContracts(db);
  const formatDateTime = await getDateTimeFormatter();

  // /contracts sends the main Cleaner Agreement only;
  // Remote Staff & Role Agreement is sent exclusively by Admin/Developer under Admin -> Staff Directory.
  const allowedTemplates: ContractTemplateId[] = [];
  if (hasPermission(user, "contracts:comprehensive"))
    allowedTemplates.push("COMPREHENSIVE");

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
            Billing &amp; Legal — Contracts
          </h1>
          <p className="text-sm text-slate-500">
            Send digital agreements via email, collect e-signatures, download
            signed PDFs, and import signed team members into CRM Staff.
          </p>
        </div>

        {/* Billing & Legal Pill Tab Switcher (RBAC-gated, consistent across Finance/Invoices/Contracts) */}
        <div className="max-w-full">
          <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-2xl p-1 shadow-xs">
            {canViewFinance && (
              <Link
                href="/finance"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <Wallet className="w-4 h-4 shrink-0" />
                Finance
              </Link>
            )}
            <Link
              href="/invoices"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
            >
              <FileText className="w-4 h-4 shrink-0" />
              Invoices
            </Link>
            {canViewFinance && canViewRecords && (
              <Link
                href="/finance?tab=records"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Records
              </Link>
            )}
            {canViewFinance && canManageCommissions && (
              <Link
                href="/finance?tab=commissions"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <Award className="w-4 h-4 shrink-0" />
                Sales Payouts &amp; Commissions
              </Link>
            )}
            <Link
              href="/contracts"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 bg-[#0a6c7a] text-white shadow-xs transition"
            >
              <FileSignature className="w-4 h-4 shrink-0" />
              Contracts
            </Link>
            {canViewAudit && (
              <Link
                href="/finance?tab=audit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Audit Log
              </Link>
            )}
          </div>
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
