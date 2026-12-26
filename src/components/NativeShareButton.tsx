"use client";

import { useState } from "react";
import { Share2, Check } from "lucide-react";
import { triggerHaptic } from "@/lib/device-features";

interface NativeShareButtonProps {
  title: string;
  text: string;
  url: string;
  label?: string;
  className?: string;
}

/**
 * Cross-platform Native Share button (iOS Share Sheet, Android Share Sheet,
 * Windows 11 Share UI). Falls back cleanly to copying the link when Web Share
 * is unavailable.
 */
export function NativeShareButton({
  title,
  text,
  url,
  label = "Share",
  className,
}: NativeShareButtonProps) {
  const [done, setDone] = useState(false);

  const handleShare = async () => {
    triggerHaptic("tap");
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        triggerHaptic("success");
        setDone(true);
        window.setTimeout(() => setDone(false), 1800);
        return;
      } catch (err) {
        // User cancelled native share sheet — do not fall back to clipboard error
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      title="Share via WhatsApp, SMS, AirDrop, or Mail"
      className={
        className ||
        "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold transition cursor-pointer"
      }
    >
      {done ? (
        <>
          <Check className="w-3.5 h-3.5 text-[#f5b841]" />
          <span>Shared</span>
        </>
      ) : (
        <>
          <Share2 className="w-3.5 h-3.5" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
