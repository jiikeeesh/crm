import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { approveQuoteAndGetCheckoutLink } from "@/lib/quote-approval";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

export const dynamic = "force-dynamic";

/**
 * Direct one-click "Proceed Further" handler:
 * Immediately approves the quote, generates/reuses the A$110.00 Square Checkout link,
 * and redirects the customer STRAIGHT to Square Checkout without showing an extra CRM page.
 */
export default async function QuoteApprovePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await getDb();
  const result = await approveQuoteAndGetCheckoutLink(db, token);

  // Immediately redirect straight to Square Checkout (no intermediate page!)
  if (result.found && !result.alreadyPaid && result.depositLink?.url) {
    redirect(result.depositLink.url);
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
          {!result.found ? (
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
          ) : result.alreadyPaid ? (
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                Booking Already Confirmed!
              </h1>
              <p className="text-sm text-slate-600">
                Hi {result.customerName}, your advance deposit for{" "}
                <strong className="font-mono">{result.leadId}</strong> has
                already been received and your booking is locked in.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                Quote Approved!
              </h1>
              <p className="text-sm text-slate-600">
                Thank you {result.customerName}! Our team has been notified for{" "}
                <strong className="font-mono">{result.leadId}</strong> and will
                send your advance deposit payment link shortly.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
            Need to adjust anything? Call <strong>02 9070 3139</strong> or email{" "}
            <a
              href="mailto:sales@squeakykleaners.com.au"
              className="text-[#0a6c7a] underline"
            >
              sales@squeakykleaners.com.au
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
