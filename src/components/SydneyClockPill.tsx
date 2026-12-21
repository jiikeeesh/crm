"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function formatSydneyNow(): string {
  try {
    return new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    }).format(new Date());
  } catch {
    return "Sydney (AEST/AEDT)";
  }
}

export function SydneyClockPill({
  variant = "dark",
}: {
  variant?: "dark" | "light";
}) {
  const [label, setLabel] = useState<string>("");

  useEffect(() => {
    const update = () => setLabel(formatSydneyNow());
    const t0 = window.setTimeout(update, 0);
    const id = window.setInterval(update, 30_000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(id);
    };
  }, []);

  const cls =
    variant === "dark"
      ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-[#cdeaf0] text-[11px] font-semibold whitespace-nowrap"
      : "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e9f6f8] border border-[#9ed6e0] text-[#07222b] text-xs font-semibold whitespace-nowrap";

  return (
    <span
      className={cls}
      title="Operations clock pinned to Sydney, Australia (AEST/AEDT)"
    >
      <Clock
        className={`w-3.5 h-3.5 shrink-0 ${
          variant === "dark" ? "text-[#f5b841]" : "text-[#0a6c7a]"
        }`}
      />
      <span>Sydney: {label || "AEST/AEDT"}</span>
    </span>
  );
}
