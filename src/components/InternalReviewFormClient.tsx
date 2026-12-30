"use client";

import { useState } from "react";
import { CheckCircle2, Star } from "lucide-react";

export function InternalReviewFormClient({
  token,
  customerName,
  serviceType,
  jobId,
  alreadySubmitted,
  existingRating,
}: {
  token: string;
  customerName: string;
  serviceType: string;
  jobId: string;
  alreadySubmitted: boolean;
  existingRating?: number | null;
}) {
  const [rating, setRating] = useState<number>(existingRating || 0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(alreadySubmitted);
  const [error, setError] = useState<string | null>(null);

  const activeStars = hoverRating || rating;

  const ratingLabel =
    activeStars === 5
      ? "Excellent — Loved it!"
      : activeStars === 4
        ? "Great — Very happy"
        : activeStars === 3
          ? "Good — Satisfied"
          : activeStars === 2
            ? "Could be better"
            : activeStars === 1
              ? "Needs attention"
              : "Tap a star to rate your clean";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      setError("Please select a star rating from 1 to 5.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not submit your feedback.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error submitting your feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Thank You, {customerName}!
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          We have received your feedback for your <strong>{serviceType}</strong>{" "}
          ({jobId}). Our Squeaky Kleaners Sydney team truly appreciates you
          taking a moment to let us know how we did!
        </p>
        <p className="text-xs text-slate-400 pt-2">
          Need anything else? Call <strong>02 9070 3139</strong> or email{" "}
          <strong>info@squeakykleaners.com.au</strong>.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-5">
      <div className="text-center space-y-1">
        <h2 className="text-lg font-bold text-slate-900">
          Hi {customerName}, how was your {serviceType}?
        </h2>
        <p className="text-xs text-slate-500">
          Job Reference: <span className="font-mono font-semibold">{jobId}</span>
        </p>
      </div>

      {/* Interactive Star Picker */}
      <div className="flex flex-col items-center gap-2 py-2">
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              onMouseEnter={() => setHoverRating(star)}
              onMouseLeave={() => setHoverRating(0)}
              aria-label={`Rate ${star} star${star === 1 ? "" : "s"}`}
              className="p-1 transition-transform hover:scale-110 cursor-pointer"
            >
              <Star
                className={`w-9 h-9 transition-colors ${
                  star <= activeStars
                    ? "fill-[#f5b841] text-[#f5b841]"
                    : "text-slate-300"
                }`}
              />
            </button>
          ))}
        </div>
        <div className="text-xs font-semibold text-[#0a6c7a]">{ratingLabel}</div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Tell us about your experience (optional)
        </label>
        <textarea
          rows={4}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="What did you love, or is there anything we can improve?"
          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0a6c7a]/25 focus:border-[#0a6c7a]"
        />
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || rating === 0}
        className="w-full py-3 px-4 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-sm font-bold cursor-pointer transition"
      >
        {submitting ? "Submitting Feedback..." : "Submit Feedback"}
      </button>
    </form>
  );
}
