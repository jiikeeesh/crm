"use client";

import { useEffect, useRef } from "react";

/**
 * Updates the OS app icon badge count on Windows Taskbar, Android Home Screen,
 * and iOS 16.4+ installed Home Screen PWAs. Fails silently on unsupported browsers.
 */
export function updateAppBadge(count: number): void {
  if (typeof navigator === "undefined") return;
  try {
    if (count > 0 && typeof navigator.setAppBadge === "function") {
      void navigator.setAppBadge(count).catch(() => {});
    } else if (typeof navigator.clearAppBadge === "function") {
      void navigator.clearAppBadge().catch(() => {});
    }
  } catch {
    // Unsupported browser / permission state
  }
}

/**
 * Triggers crisp tactile haptic vibration on Android devices.
 * Safely no-ops on iOS / desktop browsers.
 */
export function triggerHaptic(
  pattern: "tap" | "success" | "alert" = "tap"
): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    if (pattern === "success") {
      navigator.vibrate([15, 35, 25]);
    } else if (pattern === "alert") {
      navigator.vibrate([20, 45, 20]);
    } else {
      navigator.vibrate(12);
    }
  } catch {
    // Ignore if vibration blocked
  }
}

/**
 * Keeps the screen awake (iOS 16.4+, Android, Windows) while `active` is true —
 * ideal when showing a live Square Payment QR code or uploading job photos.
 */
export function useScreenWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Low battery mode or browser policy — degrade silently
      }
    };

    void acquire();

    const onVisibility = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinelRef.current && !sentinelRef.current.released) {
        void sentinelRef.current.release().catch(() => {});
      }
      sentinelRef.current = null;
    };
  }, [active]);
}
