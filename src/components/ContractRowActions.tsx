"use client";

import { useActionState, useRef, useState } from "react";
import {
  deleteContractAction,
  importContractToStaffAction,
  resendContractEmailAction,
  sendRoleAgreementAction,
} from "@/actions/contracts";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Send,
  UserPlus,
  KeyRound,
  Trash2,
} from "lucide-react";

export interface RoleAgreementDefaults {
  assignedRole: string;
  reportingTo: string;
  selectedShift: string;
  agreedCompensation: string;
  dutiesKpis: string;
  startDate: string;
}

export function ContractRowActions({
  contractId,
  contractUrl,
  status,
  templateType = "STANDARD",
  importedUserLabel,
  roleAgreementDefaults = null,
  canDelete = false,
}: {
  contractId: string;
  contractUrl: string;
  status: string;
  templateType?: string;
  importedUserLabel?: string | null;
  roleAgreementDefaults?: RoleAgreementDefaults | null;
  canDelete?: boolean;
}) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [importRole, setImportRole] = useState("CLEANER");
  const [commissionPct, setCommissionPct] = useState("0");
  const [showRoleForm, setShowRoleForm] = useState(false);
  const [confirmKind, setConfirmKind] = useState<"delete" | "resend" | null>(
    null
  );
  const deleteFormRef = useRef<HTMLFormElement | null>(null);
  const resendFormRef = useRef<HTMLFormElement | null>(null);
  const [importState, importAction, importing] = useActionState(
    importContractToStaffAction,
    undefined
  );
  const [roleState, roleAction, sendingRole] = useActionState(
    sendRoleAgreementAction,
    undefined
  );

  const copyText = async (val: string, kind: "link" | "pw") => {
    try {
      await navigator.clipboard.writeText(val);
      if (kind === "link") {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedPw(true);
        setTimeout(() => setCopiedPw(false), 2000);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => copyText(contractUrl, "link")}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
        >
          {copiedLink ? (
            <>
              <Check className="w-3 h-3 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy Link
            </>
          )}
        </button>

        {status === "PENDING" && (
          <form ref={resendFormRef} action={resendContractEmailAction}>
            <input type="hidden" name="contractId" value={contractId} />
            <button
              type="button"
              onClick={() => setConfirmKind("resend")}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Resend Email
            </button>
          </form>
        )}

        {(status === "SIGNED" || status === "IMPORTED") && (
          <a
            href={`/api/contracts/${contractId}/pdf`}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-[#0a6c7a] border border-indigo-200 text-xs font-semibold rounded-lg"
          >
            <Download className="w-3 h-3" />
            Download PDF
          </a>
        )}

        {canDelete && (
          <form ref={deleteFormRef} action={deleteContractAction}>
            <input type="hidden" name="contractId" value={contractId} />
            <button
              type="button"
              onClick={() => setConfirmKind("delete")}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          </form>
        )}
      </div>

      <ConfirmModal
        open={confirmKind === "delete"}
        title={`Delete Contract ${contractId}?`}
        description="This will permanently delete the contract and immediately expire its signing link. This action cannot be undone."
        confirmLabel="Delete Contract"
        variant="danger"
        onCancel={() => setConfirmKind(null)}
        onConfirm={() => {
          setConfirmKind(null);
          deleteFormRef.current?.requestSubmit();
        }}
      />

      <ConfirmModal
        open={confirmKind === "resend"}
        title={`Resend Contract ${contractId}?`}
        description="Send a fresh reminder email with the contract signing link from no-reply@squeakycrm.com to this recipient."
        confirmLabel="Resend Email"
        variant="warning"
        onCancel={() => setConfirmKind(null)}
        onConfirm={() => {
          setConfirmKind(null);
          resendFormRef.current?.requestSubmit();
        }}
      />

      {status === "SIGNED" &&
        templateType !== "ROLE_AGREEMENT" &&
        !importState?.imported && (
        <form
          action={importAction}
          className="flex flex-wrap items-center gap-1.5 pt-1"
        >
          <input type="hidden" name="contractId" value={contractId} />
          <select
            name="groupId"
            value={importRole}
            onChange={(e) => {
              const next = e.target.value;
              setImportRole(next);
              if (next === "SALES_REP" && commissionPct === "0") {
                setCommissionPct("10");
              } else if (next !== "SALES_REP" && commissionPct === "10") {
                setCommissionPct("0");
              }
            }}
            className="px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="CLEANER">Role: CLEANER</option>
            <option value="SALES_REP">Role: SALES_REP</option>
            <option value="DESIGN">Role: DESIGN</option>
            <option value="MANAGER">Role: MANAGER</option>
          </select>
          <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
            <span className="px-2 py-1 text-[11px] font-semibold text-slate-500 bg-slate-50 border-r border-slate-200">
              Comm %
            </span>
            <input
              name="commissionPct"
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={commissionPct}
              onChange={(e) => setCommissionPct(e.target.value)}
              title="Commission percentage for this staff member (0–100%)"
              className="w-16 px-2 py-1 text-xs text-slate-900 bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={importing}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <UserPlus className="w-3 h-3" />
            {importing ? "Importing..." : "Import as Staff"}
          </button>
        </form>
      )}

      {status === "IMPORTED" && importedUserLabel && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-emerald-700">
              Linked Staff: <strong>{importedUserLabel}</strong>
            </span>
            {templateType !== "ROLE_AGREEMENT" && roleAgreementDefaults && (
              <button
                type="button"
                onClick={() => setShowRoleForm((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#e9f6f8] hover:bg-[#d5eef2] text-[#0a6c7a] border border-[#bfe1e6] text-[11px] font-bold rounded-lg cursor-pointer"
              >
                <FileText className="w-3 h-3" />
                {showRoleForm
                  ? "Close Role Agreement"
                  : "Send Schedule A (Role Agreement)"}
              </button>
            )}
          </div>

          {roleState?.error && (
            <div className="text-[11px] text-rose-700 font-medium">
              {roleState.error}
            </div>
          )}

          {roleState?.sent && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
              <div className="font-bold">
                Schedule A ({roleState.sent.id}) sent to{" "}
                {roleState.sent.recipientEmail} for{" "}
                {roleState.sent.assignedRole}!
              </div>
              <div className="text-emerald-700">
                Email status: {roleState.sent.emailStatus}
              </div>
            </div>
          )}

          {showRoleForm &&
            templateType !== "ROLE_AGREEMENT" &&
            roleAgreementDefaults && (
              <form
                action={roleAction}
                className="p-3 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-2.5 text-xs max-w-md"
              >
                <input
                  type="hidden"
                  name="sourceContractId"
                  value={contractId}
                />
                <div className="font-bold text-[#07222b]">
                  Schedule A — Role Agreement (Auto-Filled)
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-white p-2 rounded-lg border border-slate-200">
                  <div>
                    <span className="text-slate-500">Assigned Role:</span>{" "}
                    <strong className="text-[#0a6c7a]">
                      {roleAgreementDefaults.assignedRole}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Reporting To:</span>{" "}
                    <strong className="text-slate-900">
                      {roleAgreementDefaults.reportingTo}
                    </strong>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Employment Type &amp; Hours
                    </label>
                    <input
                      name="employmentTypeHours"
                      defaultValue="Full-Time Remote (40 hrs/week)"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Start Date
                    </label>
                    <input
                      name="startDate"
                      type="date"
                      defaultValue={roleAgreementDefaults.startDate}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                    Selected Shift / Timing
                  </label>
                  <input
                    name="selectedShift"
                    defaultValue={roleAgreementDefaults.selectedShift}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                    Agreed Pay / Compensation
                  </label>
                  <input
                    name="agreedCompensation"
                    defaultValue={roleAgreementDefaults.agreedCompensation}
                    placeholder="e.g. NPR 45,000 / month or A$..."
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                    Assigned Duties / KPIs (Section 5)
                  </label>
                  <textarea
                    name="dutiesKpis"
                    rows={2}
                    defaultValue={roleAgreementDefaults.dutiesKpis}
                    className="w-full px-2 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sendingRole}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  {sendingRole
                    ? "Sending Role Agreement..."
                    : "Email Schedule A to Employee"}
                </button>
              </form>
            )}
        </div>
      )}

      {importState?.error && (
        <div className="text-[11px] text-rose-700 font-medium">
          {importState.error}
        </div>
      )}

      {importState?.imported && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-1">
          <div className="font-bold text-emerald-900 flex items-center gap-1">
            <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
            Imported as {importState.imported.staffCode} (
            {importState.imported.roleGroup})
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-emerald-800">Temp PW:</span>
            <code className="px-2 py-0.5 rounded bg-white border border-emerald-300 font-mono font-bold text-slate-900 select-all">
              {importState.imported.temporaryPassword}
            </code>
            <button
              type="button"
              onClick={() =>
                copyText(importState.imported!.temporaryPassword, "pw")
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
            >
              {copiedPw ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="text-[11px] text-emerald-700">
            Welcome login emailed to {importState.imported.email}.
          </div>
        </div>
      )}
    </div>
  );
}
