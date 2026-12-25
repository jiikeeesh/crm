"use client";

import { useActionState, useRef, useState } from "react";
import {
  deleteContractAction,
  importContractToStaffAction,
  resendContractEmailAction,
} from "@/actions/contracts";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  Check,
  Copy,
  Download,
  RefreshCw,
  UserPlus,
  KeyRound,
  Trash2,
} from "lucide-react";

export function ContractRowActions({
  contractId,
  contractUrl,
  status,
  templateType = "STANDARD",
  importedUserLabel,
  canDelete = false,
}: {
  contractId: string;
  contractUrl: string;
  status: string;
  templateType?: string;
  importedUserLabel?: string | null;
  canDelete?: boolean;
}) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [importRole, setImportRole] = useState("CLEANER");
  const [commissionPct, setCommissionPct] = useState("0");
  const [confirmKind, setConfirmKind] = useState<"delete" | "resend" | null>(
    null
  );
  const deleteFormRef = useRef<HTMLFormElement | null>(null);
  const resendFormRef = useRef<HTMLFormElement | null>(null);
  const [importState, importAction, importing] = useActionState(
    importContractToStaffAction,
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

        {(status === "PENDING" || status === "INACTIVE") && (
          <form ref={resendFormRef} action={resendContractEmailAction}>
            <input type="hidden" name="contractId" value={contractId} />
            <button
              type="button"
              onClick={() => setConfirmKind("resend")}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              {status === "INACTIVE" ? "Resend & Reactivate" : "Resend Email"}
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
        title={
          status === "INACTIVE"
            ? `Resend & Reactivate Contract ${contractId}?`
            : `Resend Contract ${contractId}?`
        }
        description={
          status === "INACTIVE"
            ? "This expired contract will be reactivated with a brand-new 7-day signing link and emailed to the recipient."
            : "Send a fresh reminder email with the contract signing link to this recipient."
        }
        confirmLabel={
          status === "INACTIVE" ? "Resend & Reactivate" : "Resend Email"
        }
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
        <div className="text-[11px] font-medium text-emerald-700">
          Linked Staff: <strong>{importedUserLabel}</strong>
          <span className="text-slate-400 ml-1.5">
            (Send Role Agreement from Admin &rarr; Staff)
          </span>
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
