"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/**
 * Keeps /contracts automatically synced across Sales, Manager, Admin, and Developer
 * sessions whenever contracts are sent, signed, imported, or deleted.
 */
export function ContractsAutoSync() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") {
        startTransition(() => {
          router.refresh();
        });
      }
    };
    const interval = window.setInterval(sync, 15_000);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
    };
  }, [router]);

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      title="Sync latest contracts across Sales, Manager, Admin & Developer"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 text-xs font-semibold cursor-pointer transition"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${pending ? "animate-spin" : ""}`} />
      {pending ? "Syncing..." : "Sync"}
    </button>
  );
}
