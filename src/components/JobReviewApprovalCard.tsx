"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Send,
  Star,
  XCircle,
} from "lucide-react";
import { reviewJobFeedbackAction } from "@/actions/reviews";

export interface JobReviewRecord {
  id: string;
  jobId: string;
  token: string;
  customerName: string;
  customerEmail: string | null;
  rating: number | null;
  comment: string | null;
  status: string;
  submittedAt: string | null;
  googleLinkSentAt: string | null;
}

export function JobReviewApprovalCard({
  review,
  canApprove,
}: {
  review: JobReviewRecord | null;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  if (!review) return null;

  const handleDecision = (decision: "APPROVE" | "DECLINE") => {
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewJobFeedbackAction({
        reviewId: review.id,
        decision,
      });
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: res.error || "Could not update review status.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: res.message || "Updated.",
      });
      router.refresh();
    });
  };

  const isSubmitted = review.status === "SUBMITTED";
  const isApproved = review.status === "APPROVED";
  const isDeclined = review.status === "DECLINED";

  return (
    <div
      className={`bg-white rounded-xl p-5 shadow-sm space-y-3 border ${
        isSubmitted
          ? "border-amber-300 bg-amber-50/30"
          : isApproved
            ? "border-emerald-200"
            : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Star className="w-4 h-4 text-[#f5b841] fill-[#f5b841]" />
            Internal Customer Review &amp; Google Gate
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Customers submit feedback internally first. Google Review link is
            only emailed/SMS&apos;d after your approval.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
            isApproved
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : isSubmitted
                ? "bg-amber-100 text-amber-800 border-amber-200"
                : isDeclined
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : "bg-sky-50 text-sky-700 border-sky-200"
          }`}
        >
          {isApproved ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approved — Google Link Sent
            </>
          ) : isSubmitted ? (
            <>
              <Clock className="w-3.5 h-3.5" />
              Review Received — Needs Approval
            </>
          ) : isDeclined ? (
            <>
              <XCircle className="w-3.5 h-3.5" />
              Kept Internal Only
            </>
          ) : (
            <>
              <Clock className="w-3.5 h-3.5" />
              Awaiting Customer Feedback
            </>
          )}
        </span>
      </div>

      {review.status === "PENDING_CUSTOMER" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-slate-600">
          <span>
            Internal review form link was sent to{" "}
            <strong>{review.customerEmail || review.customerName}</strong>.
          </span>
          <a
            href={`/review/${review.token}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#0a6c7a] font-semibold hover:underline"
          >
            Preview Form
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      ) : (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={`w-4 h-4 ${
                  s <= (review.rating || 0)
                    ? "fill-[#f5b841] text-[#f5b841]"
                    : "text-slate-300"
                }`}
              />
            ))}
            <span className="ml-1.5 text-xs font-bold text-slate-900">
              {review.rating}/5 Stars
            </span>
          </div>
          {review.comment ? (
            <p className="text-xs text-slate-700 leading-relaxed">
              &ldquo;{review.comment}&rdquo;
            </p>
          ) : (
            <p className="text-xs text-slate-400 italic">
              No written comment provided.
            </p>
          )}
        </div>
      )}

      {canApprove && isSubmitted && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("APPROVE")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {isPending
              ? "Sending..."
              : "Yes — Approve & Send Google Review Link"}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("DECLINE")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 disabled:opacity-50 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            No — Keep Internal Only
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`p-2.5 rounded-lg border text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
