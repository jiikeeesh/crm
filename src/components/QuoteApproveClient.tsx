"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

export function QuoteApproveClient({
  token,
  initiallyApproved,
}: {
  token: string;
  initiallyApproved: boolean;
}) {
  const [state, setState] = useState<"approving" | "approved" | "error">(
    initiallyApproved ? "approved" : "approving"
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initiallyApproved) return;
    let active = true;
    fetch(`/api/quote/approve/${encodeURIComponent(token)}`, {
      method: "POST",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!active) return;
        if (res.ok && data.ok) {
          setState("approved");
        } else {
          setState("error");
          setErrorMsg(data.error || "Could not confirm your approval.");
        }
      })
      .catch(() => {
        if (active) {
          setState("error");
          setErrorMsg("Network error — please click the button below to retry.");
        }
      });
    return () => {
      active = false;
    };
  }, [token, initiallyApproved]);

  const handleRetry = async () => {
    setState("approving");
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/quote/approve/${encodeURIComponent(token)}`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        setState("approved");
      } else {
        setState("error");
        setErrorMsg(data.error || "Could not confirm your approval.");
      }
    } catch {
      setState("error");
      setErrorMsg("Network error — please try again.");
    }
  };

  if (state === "approving") {
    return (
      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-[#07222b] text-sm font-semibold flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#0a6c7a]" />
        Confirming your quote approval and notifying our team...
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="space-y-3">
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {errorMsg}
        </div>
        <button
          type="button"
          onClick={() => void handleRetry()}
          className="w-full py-2.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold rounded-xl cursor-pointer"
        >
          Confirm Quote &amp; Notify Team
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
      <div className="flex items-center justify-center gap-2 font-bold text-base">
        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        Quote Approved — Our Team Has Been Notified!
      </div>
      <p className="text-xs text-emerald-800">
        Thank you! Our Squeaky Kleaners team has been notified immediately and
        will send your booking deposit link shortly to lock in your cleaning
        slot.
      </p>
    </div>
  );
}
