"use client";

import { useEffect, useState } from "react";

function computeGreeting(now: Date): { salutation: string; localLabel: string } {
  const hour = now.getHours();
  const salutation =
    hour >= 5 && hour < 12
      ? "Good morning"
      : hour >= 12 && hour < 17
        ? "Good afternoon"
        : "Good evening";

  const tz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "Local Time";
  const timeStr = now.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return { salutation, localLabel: `${timeStr} (${tz})` };
}

export function TimeGreeting({
  userName,
  className = "text-xl sm:text-2xl font-extrabold text-white tracking-tight",
  showLocalTime = false,
  lightMode = false,
}: {
  userName: string;
  className?: string;
  showLocalTime?: boolean;
  lightMode?: boolean;
}) {
  const firstName = userName.trim().split(/\s+/)[0] || userName;
  const [info, setInfo] = useState<{
    salutation: string;
    localLabel: string;
  } | null>(null);

  useEffect(() => {
    const update = () => setInfo(computeGreeting(new Date()));
    const t0 = window.setTimeout(update, 0);
    const id = window.setInterval(update, 60_000);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(id);
    };
  }, []);

  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
      <h1 className={className} suppressHydrationWarning>
        {info ? `${info.salutation}, ${firstName}` : `Welcome, ${firstName}`}
      </h1>
      {showLocalTime && info && (
        <span
          className={`text-xs font-medium ${
            lightMode ? "text-slate-500" : "text-[#cdeaf0]/80"
          }`}
          suppressHydrationWarning
        >
          &bull; {info.localLabel}
        </span>
      )}
    </div>
  );
}
