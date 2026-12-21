"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";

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
    initiallyApproved && initialDepositLink ? "approved" : "approving"
  );
  const [depositLink, setDepositLink] =
    useState<ApprovedDepositLinkInfo | null>(initialDepositLink);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initiallyApproved && initialDepositLink) return;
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
          if (data.depositLink) {
            setDepositLink(data.depositLink);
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
  }, [token, initiallyApproved, initialDepositLink]);

  useEffect(() => {
    let active = true;
    if (!depositLink?.url) return;
    QRCode.toDataURL(depositLink.url, {
      width: 200,
      margin: 2,
      color: { dark: "#07222b", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [depositLink?.url]);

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
        if (data.depositLink) {
          setDepositLink(data.depositLink);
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
        Confirming your quote &amp; preparing your A$110.00 deposit link...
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
          Confirm Quote &amp; Get Deposit Link
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
        <div className="flex items-center justify-center gap-2 font-bold text-base">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          Quote Approved!
        </div>
        <p className="text-xs text-emerald-800">
          {depositLink
            ? `Our team has been notified and your secure A$${depositLink.amount.toFixed(2)} ($100 + 10% GST) Square advance payment link & QR code have been emailed to ${depositLink.emailedTo || "your inbox"}.`
            : "Thank you! Our Squeaky Kleaners team has been notified immediately and will send your A$110.00 ($100 + 10% GST) booking deposit link shortly."}
        </p>
      </div>

      {depositLink && (
        <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-3">
          <div className="text-xs font-bold text-[#07222b]">
            Pay Advance Deposit Now (A${depositLink.amount.toFixed(2)} AUD)
          </div>
          <p className="text-[11px] text-slate-600">
            $100.00 + 10% GST ($10.00) &bull; Deducted from your final balance
            &bull; Valid for 30 minutes
          </p>

          <a
            href={depositLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold shadow-xs transition"
          >
            Pay A${depositLink.amount.toFixed(2)} Securely with Square
            <ExternalLink className="w-4 h-4" />
          </a>

          {qrDataUrl && (
            <div className="flex flex-col items-center pt-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="Square Advance Deposit QR Code"
                className="w-40 h-40 rounded-lg bg-white p-1.5 border border-slate-200"
              />
              <span className="text-[11px] text-slate-500 mt-1">
                Or scan with your phone camera to pay
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
