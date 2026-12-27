import { getDb } from "@/db";
import { syncStripePaymentLinkStatus } from "@/lib/stripe-checkout";
import { PaymentResultAutoVerify } from "@/components/PaymentResultAutoVerify";
import { CheckCircle2, Clock, XCircle } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function PaymentResultPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; ref?: string }>;
}) {
  const { status, ref } = await searchParams;
  const isSuccessParam = status === "success";
  const isCancelledParam = status === "cancelled";

  let verifiedStatus: "PAID" | "PENDING" | "EXPIRED" | null = null;
  let amount: number | null = null;
  let purpose: string | null = null;

  if (ref && isSuccessParam) {
    try {
      const db = await getDb();
      const synced = await syncStripePaymentLinkStatus(db, ref, null);
      if (synced) {
        verifiedStatus = synced.status;
        amount = synced.amount;
        purpose = synced.purpose;
      }
    } catch {
      // Fall back to friendly confirmation copy
    }
  }

  const confirmed = verifiedStatus === "PAID" || (isSuccessParam && !ref);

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
              Secure Square Payment
            </div>
          </div>
        </div>

        <div className="p-6 text-center space-y-4">
          {confirmed ? (
            <>
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Payment Received
              </h1>
              <p className="text-sm text-slate-600">
                Thank you! Your{" "}
                {purpose === "DEPOSIT"
                  ? "booking deposit"
                  : purpose === "BALANCE"
                    ? "final balance"
                    : "payment"}
                {amount ? ` of A$${amount.toFixed(2)} AUD` : ""} has been
                verified. A receipt has been emailed to you from{" "}
                <strong className="text-slate-800">
                  sales@squeakykleaners.com.au
                </strong>
                .
              </p>
              {ref && (
                <div className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg py-2 px-3">
                  Reference: {ref}
                </div>
              )}
            </>
          ) : isCancelledParam ? (
            <>
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <XCircle className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Payment Cancelled
              </h1>
              <p className="text-sm text-slate-600">
                No payment was taken. You can retry using your payment link or
                QR code (links remain valid for 30 minutes), or contact us for a
                fresh link.
              </p>
            </>
          ) : (
            <>
              {ref && isSuccessParam && (
                <PaymentResultAutoVerify linkId={ref} />
              )}
              <div className="w-12 h-12 rounded-full bg-sky-100 text-[#0a6c7a] flex items-center justify-center mx-auto">
                <Clock className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Processing Payment
              </h1>
              <p className="text-sm text-slate-600">
                Your payment is being confirmed with Square. Once verified, you
                will automatically receive a confirmation email from{" "}
                <strong className="text-slate-800">
                  sales@squeakykleaners.com.au
                </strong>
                .
              </p>
            </>
          )}

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
            Questions? Call <strong>02 9070 3139</strong> or email{" "}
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
