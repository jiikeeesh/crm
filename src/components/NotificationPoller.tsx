"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BellRing, X } from "lucide-react";
import { triggerHaptic, updateAppBadge } from "@/lib/device-features";

interface PolledNotification {
  id: string;
  eventType: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}

function getTargetHref(n: PolledNotification): string {
  if (n.entityType === "LEAD" && n.entityId) return `/leads/${n.entityId}`;
  if (n.entityType === "JOB" && n.entityId) {
    if (
      n.eventType === "CLEANER_JOB_OFFER" ||
      n.eventType === "JOB_ASSIGNED"
    ) {
      return "/cleaner";
    }
    return `/jobs/${n.entityId}`;
  }
  if (n.entityType === "WEB_SEO_TASK") return "/websites-seo";
  return "/notifications";
}

export function NotificationPoller({ userId }: { userId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const [toasts, setToasts] = useState<PolledNotification[]>([]);
  const [permState, setPermState] = useState<
    "unsupported" | "default" | "granted" | "denied"
  >("unsupported");
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const shownIdsRef = useRef<Set<string>>(new Set());
  const latestLeadIdRef = useRef<string | null | undefined>(undefined);

  const storageKey = `sk_notif_last_${userId}`;
  const dismissKey = `sk_notif_banner_dismissed_${userId}`;

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Register Service Worker so OS notifications work in background on phones & PCs
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore registration error on restricted origins
      });
    }

    const initTimer = window.setTimeout(() => {
      if ("Notification" in window) {
        setPermState(Notification.permission);
        setBannerDismissed(
          localStorage.getItem(dismissKey) === "1" ||
            Notification.permission !== "default"
        );
      }
    }, 0);

    // Initialize cursor on first visit so old history doesn't spam toasts
    if (!localStorage.getItem(storageKey)) {
      localStorage.setItem(storageKey, new Date().toISOString());
    }

    const showOsNotification = async (n: PolledNotification) => {
      if (typeof window === "undefined" || !("Notification" in window)) return;
      if (Notification.permission !== "granted") return;

      const url = getTargetHref(n);
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(n.title, {
            body: n.message,
            tag: n.id,
            data: { url },
          });
          return;
        }
      } catch {
        // Fallback to Window Notification API
      }

      try {
        const notif = new Notification(n.title, {
          body: n.message,
          tag: n.id,
        });
        notif.onclick = () => {
          window.focus();
          window.location.href = url;
        };
      } catch {
        // Ignore if browser blocks background Notification constructor
      }
    };

    let cancelled = false;

    const poll = async () => {
      if (cancelled) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      const since = localStorage.getItem(storageKey) || new Date().toISOString();
      try {
        const res = await fetch(
          `/api/notifications/poll?since=${encodeURIComponent(since)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          serverTime?: string;
          unreadCount?: number;
          syncedLeadsCount?: number;
          syncedPaymentsCount?: number;
          latestLeadId?: string | null;
          notifications?: PolledNotification[];
        };
        if (typeof data.unreadCount === "number") {
          updateAppBadge(data.unreadCount);
        }

        // Detect new website/CRM leads or verified Square payments synced in background
        let hasNewLeadOrPaymentOnServer =
          (data.syncedLeadsCount ?? 0) > 0 ||
          (data.syncedPaymentsCount ?? 0) > 0;
        if (latestLeadIdRef.current === undefined) {
          latestLeadIdRef.current = data.latestLeadId ?? null;
        } else if (
          data.latestLeadId &&
          data.latestLeadId !== latestLeadIdRef.current
        ) {
          latestLeadIdRef.current = data.latestLeadId;
          hasNewLeadOrPaymentOnServer = true;
        }

        const items = (data.notifications || []).filter(
          (n) => !shownIdsRef.current.has(n.id)
        );
        const hasLeadOrJobNotif = items.some(
          (n) =>
            n.entityType === "LEAD" ||
            n.entityType === "JOB" ||
            n.entityType === "PAYMENT"
        );

        if (items.length > 0) {
          // Advance cursor to newest notification timestamp
          const newest = items[0].createdAt;
          localStorage.setItem(storageKey, newest);
          triggerHaptic("alert");

          for (const item of items.slice().reverse()) {
            shownIdsRef.current.add(item.id);
            void showOsNotification(item);
          }

          setToasts((prev) => [...items, ...prev].slice(0, 4));
          window.dispatchEvent(
            new CustomEvent("sk:new-notification", {
              detail: { count: items.length },
            })
          );
        } else if (data.serverTime && !localStorage.getItem(storageKey)) {
          localStorage.setItem(storageKey, data.serverTime);
        }

        // Live-update /leads, /leads/[id], /dashboard, /sales, /jobs, /finance automatically
        // (skip only if the user is actively typing in an input/textarea/select)
        if (hasNewLeadOrPaymentOnServer || hasLeadOrJobNotif) {
          const curPath = pathnameRef.current || "";
          const onLivePage =
            curPath === "/leads" ||
            curPath.startsWith("/leads/") ||
            curPath === "/dashboard" ||
            curPath === "/sales" ||
            curPath === "/jobs" ||
            curPath.startsWith("/jobs/") ||
            curPath === "/finance";
          const activeTag = document.activeElement?.tagName?.toUpperCase();
          const isTyping =
            activeTag === "INPUT" ||
            activeTag === "TEXTAREA" ||
            activeTag === "SELECT";
          if (onLivePage && !isTyping) {
            router.refresh();
          }
        }
      } catch {
        // Offline or transient network error — will retry on next interval
      }
    };

    const intervalId = window.setInterval(poll, 60_000);
    const onFocus = () => {
      void poll();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Initial check after 3 seconds
    const bootTimer = window.setTimeout(poll, 3_000);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
      window.clearTimeout(bootTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [userId, storageKey, dismissKey, router]);

  const requestPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const result = await Notification.requestPermission();
      setPermState(result);
      if (result !== "default") {
        setBannerDismissed(true);
      }
    } catch {
      setBannerDismissed(true);
    }
  };

  const dismissBanner = () => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(dismissKey, "1");
    } catch {
      // ignore
    }
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <>
      {/* One-click prompt to enable background PC & Phone OS alerts */}
      {permState === "default" && !bannerDismissed && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 right-4 z-50 max-w-xs bg-[#07222b] text-white border border-[#244475] rounded-2xl shadow-lg p-3.5 flex items-start gap-3 crm-toast-in">
          <div className="w-8 h-8 rounded-xl bg-[#0a6c7a] flex items-center justify-center shrink-0 mt-0.5">
            <BellRing className="w-4 h-4 text-white crm-bell-ring" />
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="text-xs font-bold leading-snug">
              Enable Live Phone &amp; PC Alerts
            </div>
            <p className="text-[11px] text-sky-200/80 leading-relaxed">
              Get instant notifications for assigned jobs, transferred leads,
              and tasks even when running in the background.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={requestPermission}
                className="px-3 py-1 bg-[#00d084] hover:bg-emerald-400 text-slate-950 text-[11px] font-bold rounded-lg cursor-pointer"
              >
                Enable Alerts
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                className="px-2 py-1 text-[11px] text-sky-200/75 hover:text-white cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live In-App Toast Stack (Dynamic Island & Android cutout safe) */}
      {toasts.length > 0 && (
        <div
          style={{ top: "calc(env(safe-area-inset-top) + 1rem)" }}
          className="fixed right-4 z-50 w-[calc(100vw-2rem)] max-w-sm space-y-2"
        >
          {toasts.map((t, index) => (
            <div
              key={t.id}
              style={{ animationDelay: `${index * 45}ms` }}
              className="bg-white/95 backdrop-blur-md border border-indigo-200 rounded-2xl shadow-lg p-3.5 flex items-start gap-3 crm-toast-in"
            >
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#0a6c7a] flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4 crm-bell-ring" />
              </div>
              <div className="flex-1 min-w-0">
                <Link
                  href={getTargetHref(t)}
                  onClick={() => dismissToast(t.id)}
                  className="text-xs font-bold text-slate-900 hover:text-[#0a6c7a] block leading-snug"
                >
                  {t.title}
                </Link>
                <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                  {t.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Close notification"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
