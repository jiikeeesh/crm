"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Search,
  Send,
  Star,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  deleteJobReviewAction,
  reviewJobFeedbackAction,
} from "@/actions/reviews";

export interface AnalyticsReviewItem {
  id: string;
  jobId: string;
  leadId: string | null;
  token: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  serviceType: string;
  rating: number | null;
  comment: string | null;
  status: string; // PENDING_CUSTOMER | SUBMITTED | APPROVED | DECLINED
  submittedAt: string | null;
  reviewedAt: string | null;
  googleLinkSentAt: string | null;
  createdAt: string;
  createdAtFormatted: string;
  submittedAtFormatted: string | null;
}

interface Props {
  reviews: AnalyticsReviewItem[];
  canApprove: boolean;
  canDelete?: boolean;
  appBaseUrl: string;
}

export function AnalyticsReviewsHub({
  reviews,
  canApprove,
  canDelete = false,
  appBaseUrl,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<
    "ALL" | "SUBMITTED" | "APPROVED" | "DECLINED" | "PENDING_CUSTOMER"
  >("ALL");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const submitted = reviews.filter((r) => r.status === "SUBMITTED").length;
    const approved = reviews.filter((r) => r.status === "APPROVED").length;
    const declined = reviews.filter((r) => r.status === "DECLINED").length;
    const pendingCustomer = reviews.filter((r) => r.status === "PENDING_CUSTOMER").length;
    const rated = reviews.filter((r) => typeof r.rating === "number" && r.rating > 0);
    const avgRating =
      rated.length > 0
        ? (rated.reduce((s, r) => s + (r.rating || 0), 0) / rated.length).toFixed(1)
        : "—";
    return { submitted, approved, declined, pendingCustomer, avgRating, ratedCount: rated.length };
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filter !== "ALL" && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.jobId.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.customerEmail || "").toLowerCase().includes(q) ||
        r.serviceType.toLowerCase().includes(q) ||
        (r.comment || "").toLowerCase().includes(q)
      );
    });
  }, [reviews, query, filter]);

  function handleDecision(reviewId: string, decision: "APPROVE" | "DECLINE") {
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewJobFeedbackAction({ reviewId, decision });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text:
            res.message ||
            (decision === "APPROVE"
              ? "Approved! Google Review link sent to the customer."
              : "Marked as Internal Only — Google Review link not sent."),
        });
        router.refresh();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "Could not update review status.",
        });
      }
    });
  }

  function handleDelete(r: AnalyticsReviewItem) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Delete review ${r.id} for ${r.customerName} (${r.jobId})? This cannot be undone.`
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteJobReviewAction({ reviewId: r.id });
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: res.message || `Review ${r.id} deleted.`,
        });
        router.refresh();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "Could not delete review.",
        });
      }
    });
  }

  function handleCopyLink(r: AnalyticsReviewItem) {
    const url = `${appBaseUrl}/review/${r.token}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(r.id);
    setTimeout(() => setCopiedId((cur) => (cur === r.id ? null : cur)), 2000);
  }

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilter("SUBMITTED")}
          className={`text-left bg-white border rounded-2xl p-4 shadow-xs transition cursor-pointer ${
            filter === "SUBMITTED"
              ? "ring-2 ring-amber-500 border-amber-500"
              : "border-amber-200 hover:border-amber-300"
          }`}
        >
          <div className="text-xs font-semibold text-amber-800">
            Awaiting Approval
          </div>
          <div className="text-2xl font-bold text-amber-900 mt-1">
            {stats.submitted}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Ready to review &amp; send to Google
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilter("APPROVED")}
          className={`text-left bg-white border rounded-2xl p-4 shadow-xs transition cursor-pointer ${
            filter === "APPROVED"
              ? "ring-2 ring-emerald-500 border-emerald-500"
              : "border-emerald-200 hover:border-emerald-300"
          }`}
        >
          <div className="text-xs font-semibold text-emerald-800">
            Approved &amp; Sent to Google
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {stats.approved}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Google Review invite delivered
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">
            Average Internal Rating
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 flex items-center gap-1.5">
            <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
            {stats.avgRating}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            From {stats.ratedCount} submitted review(s)
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFilter("PENDING_CUSTOMER")}
          className={`text-left bg-white border rounded-2xl p-4 shadow-xs transition cursor-pointer ${
            filter === "PENDING_CUSTOMER"
              ? "ring-2 ring-[#0a6c7a] border-[#0a6c7a]"
              : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">
            Waiting on Customer
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {stats.pendingCustomer}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Internal form link sent
          </div>
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search + Filter Pills */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Job ID, Client Name, Email, Service, or Review comment..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ALL", label: `All (${reviews.length})` },
              { id: "SUBMITTED", label: `Needs Approval (${stats.submitted})` },
              { id: "APPROVED", label: `Approved (${stats.approved})` },
              { id: "DECLINED", label: `Internal Only (${stats.declined})` },
              { id: "PENDING_CUSTOMER", label: `Pending (${stats.pendingCustomer})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition ${
                filter === pill.id
                  ? "bg-[#0a6c7a] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reviews List */}
      <div className="space-y-3">
        {filtered.map((r) => (
          <div
            key={r.id}
            className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 ${
              r.status === "SUBMITTED"
                ? "border-amber-300 bg-amber-50/20"
                : "border-slate-200"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/jobs/${r.jobId}`}
                    className="font-mono text-xs font-bold text-[#0a6c7a] bg-[#e9f6f8] px-2 py-0.5 rounded hover:underline"
                  >
                    {r.jobId}
                  </Link>
                  <span className="font-bold text-slate-900 text-sm">
                    {r.customerName}
                  </span>
                  <span className="text-xs text-slate-500">
                    • {r.serviceType}
                  </span>
                  {r.status === "SUBMITTED" && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                      Needs Approval
                    </span>
                  )}
                  {r.status === "APPROVED" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Approved &amp; Google Link Sent
                    </span>
                  )}
                  {r.status === "DECLINED" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700">
                      <XCircle className="w-3 h-3" />
                      Internal Only
                    </span>
                  )}
                  {r.status === "PENDING_CUSTOMER" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                      <Clock className="w-3 h-3" />
                      Waiting for Customer
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {r.customerEmail || "No email"}
                  {r.customerPhone ? ` • ${r.customerPhone}` : ""} • Requested{" "}
                  {r.createdAtFormatted}
                  {r.submittedAtFormatted
                    ? ` • Submitted ${r.submittedAtFormatted}`
                    : ""}
                </div>
              </div>

              {/* Star Rating */}
              {typeof r.rating === "number" && r.rating > 0 && (
                <div className="flex items-center gap-1 shrink-0">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-4 h-4 ${
                        n <= (r.rating || 0)
                          ? "text-amber-400 fill-amber-400"
                          : "text-slate-200"
                      }`}
                    />
                  ))}
                  <span className="ml-1 text-xs font-bold text-slate-800">
                    {r.rating}/5
                  </span>
                </div>
              )}
            </div>

            {r.comment ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 italic">
                &ldquo;{r.comment}&rdquo;
              </div>
            ) : (
              <div className="text-xs text-slate-400">
                {r.status === "PENDING_CUSTOMER"
                  ? "Customer has not submitted their internal review yet."
                  : "No written comment provided."}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/jobs/${r.jobId}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Job
                </Link>
                <button
                  type="button"
                  onClick={() => handleCopyLink(r)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedId === r.id ? "Copied Link!" : "Copy Review Link"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canApprove && r.status === "SUBMITTED" && (
                  <>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision(r.id, "DECLINE")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Keep Internal Only
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision(r.id, "APPROVE")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Approve &amp; Send Google Review Link
                    </button>
                  </>
                )}
                {canDelete && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleDelete(r)}
                    title="Delete this review"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}

        {filtered.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-400">
            No customer reviews match your filter yet.
          </div>
        )}
      </div>
    </div>
  );
}
