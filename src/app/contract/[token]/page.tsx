import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contracts } from "@/db/schema";
import {
  COMPANY,
  formatAuDate,
  formatAuDateTime,
  formatPayStructure,
  getContractTemplate,
  type ContractFormValues,
} from "@/lib/contract-template";
import { PublicContractForm } from "./PublicContractForm";
import { isContractLinkExpired } from "@/lib/contract-expiry";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";

export default async function PublicContractPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await getDb();

  const contract =
    token && token.length >= 16
      ? (
          await db
            .select()
            .from(contracts)
            .where(eq(contracts.token, token))
            .limit(1)
        )[0]
      : null;

  const tpl = getContractTemplate(contract?.templateType);
  let prefilledForm: Partial<ContractFormValues> | null = null;
  if (contract?.formData) {
    try {
      prefilledForm = JSON.parse(contract.formData) as Partial<ContractFormValues>;
    } catch {
      prefilledForm = null;
    }
  }
  const roleSchedule = prefilledForm?.roleSchedule || null;

  return (
    <div className="min-h-screen bg-[#f1f5f9] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Official Squeaky Kleaners Header */}
        <div className="bg-[#0f172a] text-white rounded-2xl overflow-hidden shadow-sm border border-slate-800">
          <div className="h-1 bg-[#2563eb]" />
          <div className="p-5 sm:p-6 flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className="w-14 h-14 rounded-xl object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                {COMPANY.legalName} &bull; ABN {COMPANY.abn}
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold leading-tight mt-0.5">
                {tpl.title}
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {tpl.subtitle}
              </p>
            </div>
          </div>
        </div>

        {!contract ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
            <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">
              Contract Link Expired or Invalid
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              This contract link has expired or been removed. Please contact
              Squeaky Kleaners at{" "}
              <a
                href="mailto:sales@squeakykleaners.com.au"
                className="text-[#0a6c7a] font-semibold underline"
              >
                sales@squeakykleaners.com.au
              </a>{" "}
              if you need a new link.
            </p>
          </div>
        ) : contract.status === "IMPORTED" ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
            <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-900">
                Contract Link Expired
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                This contract link has expired because your onboarding is
                complete and your Squeaky Kleaners staff account credentials
                have been issued.
              </p>
            </div>
            <div className="pt-2">
              <a
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold rounded-xl shadow-sm transition"
              >
                Sign In to Squeaky CRM &rarr;
              </a>
            </div>
          </div>
        ) : isContractLinkExpired(contract) ? (
          <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">
              Contract Link Expired (7-Day Limit)
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Contract <strong>{contract.id}</strong> was not completed within 7
              days and has been marked <strong>Inactive</strong>. Please contact
              Squeaky Kleaners at{" "}
              <a
                href="mailto:info@squeakykleaners.com.au"
                className="text-[#0a6c7a] font-semibold underline"
              >
                info@squeakykleaners.com.au
              </a>{" "}
              or{" "}
              <a
                href="mailto:sales@squeakykleaners.com.au"
                className="text-[#0a6c7a] font-semibold underline"
              >
                sales@squeakykleaners.com.au
              </a>{" "}
              so our team can resend a fresh contract link.
            </p>
          </div>
        ) : contract.status !== "PENDING" ? (
          <div className="bg-white border border-emerald-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-900">
                Contract Already Signed
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Contract <strong>{contract.id}</strong> for{" "}
                <strong>{contract.recipientName}</strong> was signed on{" "}
                <strong>{formatAuDateTime(contract.signedAt)}</strong> and is
                permanently locked.
              </p>
            </div>
            <div className="pt-2">
              <a
                href={`/api/contract/${token}/pdf`}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold rounded-xl shadow-sm transition"
              >
                <Download className="w-4 h-4" />
                Download Signed Contract (PDF)
              </a>
            </div>
          </div>
        ) : (
          <>
            {/* Engagement & Parties Summary */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {tpl.intro}{" "}
                  <strong className="text-slate-900">
                    {formatAuDate(new Date().toISOString())}
                  </strong>
                </span>
                <span className="font-mono font-bold text-[#0a6c7a] bg-indigo-50 px-2.5 py-0.5 rounded">
                  Ref: {contract.id}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-slate-900 uppercase">
                    1. The Company (&ldquo;Company&rdquo;)
                  </div>
                  <div>
                    <span className="text-slate-500">Legal Name:</span>{" "}
                    <strong>{COMPANY.legalName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">ABN:</span>{" "}
                    <strong className="font-mono">{COMPANY.abn}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Address:</span>{" "}
                    <strong>{COMPANY.address}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Signatory:</span>{" "}
                    <strong>
                      {COMPANY.signatoryName} ({COMPANY.signatoryTitle})
                    </strong>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-1">
                  <div className="font-bold text-slate-900 uppercase">
                    Engagement Terms
                  </div>
                  <div>
                    <span className="text-slate-500">Email:</span>{" "}
                    <strong>{contract.recipientEmail}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Role:</span>{" "}
                    <strong>{contract.roleTitle}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Payment:</span>{" "}
                    <strong>
                      {formatPayStructure(contract.payType, contract.payRate)}
                    </strong>
                  </div>
                  {contract.startDate && (
                    <div>
                      <span className="text-slate-500">Start Date:</span>{" "}
                      <strong>{contract.startDate}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Full Contract Terms */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5 shadow-xs">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  Agreement Terms &amp; Conditions
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Please read all {tpl.sectionCount} sections carefully before
                  completing and signing below.
                </p>
              </div>

              <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
                {tpl.keyNotice && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 border-l-4 border-l-[#07222b] text-[13px] text-slate-800 leading-relaxed">
                    <strong className="text-[#07222b]">KEY NOTICE:</strong>{" "}
                    {tpl.keyNotice.replace(/^KEY NOTICE:\s*/i, "")}
                  </div>
                )}
                {(tpl.id === "ROLE_AGREEMENT" || tpl.id === "REMOTE_NEPAL") &&
                  roleSchedule && (
                  <section className="space-y-2.5">
                    <h3 className="text-xs font-extrabold text-[#07222b] uppercase tracking-wide border-b border-slate-100 pb-1">
                      SCHEDULE A — EMPLOYEE &amp; ROLE DETAILS
                    </h3>
                    <div className="overflow-hidden rounded-xl border border-slate-200 text-xs">
                      <table className="w-full text-left">
                        <tbody className="divide-y divide-slate-200">
                          {[
                            ["Employee Full Legal Name", prefilledForm?.fullLegalName || contract.recipientName],
                            ["Citizenship / PAN / ID No.", prefilledForm?.abn || "To be confirmed below"],
                            ["Assigned Role / Title", roleSchedule.assignedRole],
                            ["Work Mode & Location", roleSchedule.workMode],
                            ["Reporting To", roleSchedule.reportingTo],
                            ["Start Date", formatAuDate(contract.startDate)],
                            ["Probation Period", roleSchedule.probationPeriod],
                            ["Employment Type & Hours", roleSchedule.employmentTypeHours],
                            ["Selected Shift / Timing", roleSchedule.selectedShift],
                            ["Agreed Pay / Compensation", roleSchedule.agreedCompensation],
                          ].map(([label, val]) => (
                            <tr key={label} className="bg-white">
                              <td className="px-3.5 py-2.5 font-semibold text-slate-700 bg-slate-50 w-2/5">
                                {label}
                              </td>
                              <td className="px-3.5 py-2.5 font-bold text-slate-900">
                                {val}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {tpl.sections.map((sec) => (
                  <section key={sec.heading} className="space-y-2">
                    <h3 className="text-xs font-extrabold text-[#07222b] uppercase tracking-wide border-b border-slate-100 pb-1">
                      {sec.heading}
                    </h3>
                    {sec.clauses.map((cl, idx) => (
                      <div key={idx} className="space-y-1">
                        <p className="text-[13px]">
                          {cl.n && (
                            <strong className="text-slate-900 mr-1.5">
                              {cl.n}
                            </strong>
                          )}
                          {cl.text}
                        </p>
                        {cl.bullets && (
                          <ul className="list-disc pl-6 space-y-0.5 text-[13px] text-slate-600">
                            {cl.bullets.map((b) => (
                              <li key={b}>{b}</li>
                            ))}
                          </ul>
                        )}
                        {cl.after && (
                          <p className="text-[13px] pl-4">{cl.after}</p>
                        )}
                      </div>
                    ))}
                  </section>
                ))}

                {(tpl.id === "ROLE_AGREEMENT" || tpl.id === "REMOTE_NEPAL") &&
                  roleSchedule?.dutiesKpis && (
                  <section className="space-y-2">
                    <h3 className="text-xs font-extrabold text-[#07222b] uppercase tracking-wide border-b border-slate-100 pb-1">
                      SCHEDULE A — ROLE-SPECIFIC DUTIES &amp; KPIS
                    </h3>
                    <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] text-[13px] text-slate-800 whitespace-pre-line leading-relaxed">
                      <div className="text-xs font-bold text-[#07222b] mb-1">
                        Assigned Duties / KPIs / Role Notes ({roleSchedule.assignedRole}):
                      </div>
                      {roleSchedule.dutiesKpis}
                    </div>
                  </section>
                )}
              </div>
            </div>

            {/* Contractor Details & Digital Signature Form */}
            <PublicContractForm
              token={token}
              contractId={contract.id}
              templateType={tpl.id}
              defaultName={prefilledForm?.fullLegalName || contract.recipientName || ""}
              defaultEmail={prefilledForm?.email || contract.recipientEmail}
              defaultStartDate={prefilledForm?.startDate || contract.startDate || ""}
              defaultAbn={prefilledForm?.abn || ""}
              defaultAddress={prefilledForm?.address || ""}
              defaultPhone={prefilledForm?.phone || ""}
            />
          </>
        )}

        <footer className="text-center text-xs text-slate-400 pt-2">
          {COMPANY.legalName} &bull; ABN {COMPANY.abn} &bull; {COMPANY.address}
        </footer>
      </div>
    </div>
  );
}
