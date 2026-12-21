"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";

export interface ApprovedDepositLinkInfo {
  id: string;
  url: string;
  amount: number;
  expiresAt: string;
  emailedTo: string | null;
}

export function QuoteApproveClient({
  token,
  initiallyApproved,
  initialDepositLink = null,
}: {
  token: string;
  initiallyApproved: boolean;
  initialDepositLink?: ApprovedDepositLinkInfo | null;
}) {
  const [state, setState] = useState<"approving" | "approved" | "error">(
    initiallyApproved ? "approved" : "approving"
  );
  const [emailedTo, setEmailedTo] = useState<string | null>(
    initialDepositLink?.emailedTo || null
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
          depositLink?: ApprovedDepositLinkInfo | null;
        };
        if (!active) return;
        if (res.ok && data.ok) {
          setState("approved");
          if (data.depositLink?.emailedTo) {
            setEmailedTo(data.depositLink.emailedTo);
          }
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
        depositLink?: ApprovedDepositLinkInfo | null;
      };
      if (res.ok && data.ok) {
        setState("approved");
        if (data.depositLink?.emailedTo) {
          setEmailedTo(data.depositLink.emailedTo);
        }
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
        Confirming your quote &amp; sending your advance payment email...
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
          Proceed Further
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
      <div className="flex items-center justify-center gap-2 font-bold text-base">
        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        Quote Confirmed!
      </div>
      <p className="text-xs text-emerald-800 leading-relaxed">
        Thank you! Our team has been notified and we have sent a{" "}
        <strong>separate email</strong> from{" "}
        <strong>sales@squeakykleaners.com.au</strong>
        {emailedTo ? (
          <>
            {" "}
            to <strong>{emailedTo}</strong>
          </>
        ) : null}{" "}
        with your <strong>A$110.00 ($100 + 10% GST)</strong> Square advance
        payment link &amp; QR code.
      </p>
      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0a6c7a] bg-white border border-emerald-200 rounded-lg px-3 py-1.5 mt-1">
        <Mail className="w-3.5 h-3.5" />
        Please check your inbox to complete the advance deposit
      </div>
    </div>
  );
}
