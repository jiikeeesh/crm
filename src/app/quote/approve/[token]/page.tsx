import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { leads, paymentLinks } from "@/db/schema";
import {
  getPaymentLinkExpiresAt,
  isPaymentLinkExpired,
} from "@/lib/stripe-checkout";
import { QuoteApproveClient } from "@/components/QuoteApproveClient";
import { AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function QuoteApprovePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await getDb();

  const lead = (
    await db
      .select()
      .from(leads)
      .where(eq(leads.quoteApprovalToken, token))
      .limit(1)
  )[0];

  let initialDepositLink: {
    id: string;
    url: string;
    amount: number;
    expiresAt: string;
    emailedTo: string | null;
  } | null = null;

  if (lead?.quoteApprovedAt) {
    const existingLinks = await db
      .select()
      .from(paymentLinks)
      .where(
        and(
          eq(paymentLinks.leadId, lead.id),
          eq(paymentLinks.purpose, "DEPOSIT"),
          eq(paymentLinks.status, "PENDING")
        )
      )
      .orderBy(desc(paymentLinks.createdAt))
      .limit(1);
    const active =
      existingLinks[0] && !isPaymentLinkExpired(existingLinks[0].createdAt)
        ? existingLinks[0]
        : null;
    if (active) {
      initialDepositLink = {
        id: active.id,
        url: active.url,
        amount: active.amount,
        expiresAt: getPaymentLinkExpiresAt(active.createdAt),
        emailedTo: lead.email || null,
      };
    }
  }

  return (
    <div className="min-h-screen bg-[#f3f8f8] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="h-1.5 bg-[#0a6c7a]" />
        <div className="bg-[#07222b] px-6 py-5 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Squeaky Kleaners"
            className="w-10 h-10 rounded-lg object-contain bg-white/10 p-1"
          />
          <div>
            <div className="text-white font-bold text-base leading-tight">
              Squeaky Kleaners
            </div>
            <div className="text-[#f5b841] text-xs font-medium">
              Quote Confirmation
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5 text-center">
          {!lead ? (
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                Quote Link Not Found
              </h1>
              <p className="text-sm text-slate-600">
                This quote approval link is invalid or has expired. Please
                contact our team and we will gladly send a fresh quote.
              </p>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Hi {lead.customerName}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Quote Reference: <span className="font-mono font-semibold">{lead.id}</span>
                </p>
              </div>

              <div className="bg-[#f3f8f8] border border-[#cde0e3] rounded-xl p-4 text-left text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Service</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {lead.serviceType}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Address</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {lead.address}
                  </span>
                </div>
                {lead.preferredDate && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Preferred Date</span>
                    <span className="font-semibold text-slate-900">
                      {lead.preferredDate}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2 pt-2 border-t border-[#cde0e3]">
                  <span className="font-bold text-[#07222b]">Total Quote</span>
                  <span className="text-base font-extrabold text-[#0a6c7a]">
                    A${lead.quotedAmount.toFixed(2)} AUD
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[#e2eef0] text-[11px] text-amber-900">
                  <span className="font-semibold">
                    Advance Deposit ($100 + 10% GST)
                  </span>
                  <span className="font-bold">A$110.00 AUD</span>
                </div>
              </div>

              <QuoteApproveClient
                token={token}
                initiallyApproved={Boolean(lead.quoteApprovedAt)}
                initialDepositLink={initialDepositLink}
              />
            </>
          )}

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
            Need to adjust anything? Call <strong>02 9070 3139</strong> or email{" "}
            <a
              href="mailto:sales@squeakykleaners.com.au"
              className="text-[#0a6c7a] underline"
            >
              sales@squeakykleaners.com.au
            </a>
            .
          </div>
        </div>
      </div>
    </div>
  );
}
