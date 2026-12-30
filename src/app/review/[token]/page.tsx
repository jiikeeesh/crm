import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobReviews } from "@/db/schema";
import { InternalReviewFormClient } from "@/components/InternalReviewFormClient";

export default async function PublicJobReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await getDb();

  const review = (
    await db
      .select()
      .from(jobReviews)
      .where(eq(jobReviews.token, token))
      .limit(1)
  )[0];

  return (
    <div className="min-h-screen bg-[#f3f8f8] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#cde0e3] shadow-sm overflow-hidden">
        <div className="bg-[#07222b] px-6 py-5 border-b-4 border-[#f5b841] flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Squeaky Kleaners"
            className="w-11 h-11 rounded-lg bg-white/10 p-1 object-contain"
          />
          <div>
            <div className="text-base font-bold text-white">
              Squeaky Kleaners
            </div>
            <div className="text-xs text-[#a4ced6]">
              Customer Feedback &amp; Quality Check
            </div>
          </div>
        </div>

        {!review ? (
          <div className="p-6 text-center space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              Review Link Not Found
            </h2>
            <p className="text-xs text-slate-500">
              This feedback link is invalid or has expired. If you need help,
              please call <strong>02 9070 3139</strong>.
            </p>
          </div>
        ) : (
          <InternalReviewFormClient
            token={review.token}
            customerName={review.customerName}
            serviceType={review.serviceType}
            jobId={review.jobId}
            alreadySubmitted={review.status !== "PENDING_CUSTOMER"}
            existingRating={review.rating}
          />
        )}
      </div>

      <p className="text-[11px] text-slate-400 mt-4 text-center">
        Squeaky Kleaners Pty Ltd • Greater Sydney, NSW • squeakykleaners.com.au
      </p>
    </div>
  );
}
