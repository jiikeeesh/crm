"use client";

import { useEffect, useState } from "react";
import { Download, MonitorSmartphone, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PwaInstallButton({
  variant = "sidebar",
  collapsed = false,
}: {
  variant?: "sidebar" | "mobile-topbar";
  collapsed?: boolean;
}) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/i.test(ua) ||
      (ua.includes("Mac") && "ontouchend" in document);

    const initTimer = window.setTimeout(() => {
      setIsStandalone(standalone);
      setIsIos(iosDevice);
    }, 0);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowGuide(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (isStandalone) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setDeferredPrompt(null);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === "mobile-topbar" ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installing}
          aria-label="Install CRM App"
          title="Install CRM App"
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#0e3642] text-[#f5b841] hover:bg-[#144a5a] transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
        </button>
      ) : collapsed ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installing}
          aria-label="Install App on PC / Tablet"
          title="Install App on PC / Tablet"
          className="w-full flex items-center justify-center py-2 rounded-lg bg-[#0a6c7a]/25 hover:bg-[#0a6c7a] text-[#f5b841] hover:text-white border border-[#f5b841]/30 transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          disabled={installing}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a6c7a]/30 hover:bg-[#0a6c7a] text-[#f5b841] hover:text-white border border-[#f5b841]/35 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          {installing ? "Installing..." : "Install App"}
        </button>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Squeaky Kleaners CRM App"
          className="fixed inset-0 z-[110] bg-[#07222b]/65 backdrop-blur-xs flex items-center justify-center p-4 crm-backdrop-in"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden crm-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#07222b] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#0a6c7a] text-[#f5b841] flex items-center justify-center shrink-0">
                  <MonitorSmartphone className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold">
                    Install Squeaky Kleaners CRM
                  </h3>
                  <p className="text-[11px] text-[#9ed6e0]/80">
                    Runs full-screen like a native app on PC, iPhone, iPad &amp;
                    Android
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              {isIos ? (
                <div className="p-3.5 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-2">
                  <div className="font-bold text-[#07222b] flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-[#0a6c7a]" />
                    On iPhone / iPad (Safari):
                  </div>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>
                      Tap the <strong>Share</strong> icon in Safari&apos;s
                      toolbar.
                    </li>
                    <li>
                      Scroll down and tap{" "}
                      <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> — the CRM will open full-screen
                      with full Dynamic Island support.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-2">
                  <div className="font-bold text-[#07222b]">
                    On PC (Chrome / Edge) or Android:
                  </div>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>
                      Click the <strong>Install</strong> icon (monitor with
                      down-arrow) on the right side of your browser&apos;s
                      address bar.
                    </li>
                    <li>
                      Or open browser menu (<strong>⋮</strong>) &rarr;{" "}
                      <strong>Install Squeaky Kleaners Operations CRM</strong>{" "}
                      (or <strong>Add to Home screen</strong> on Android).
                    </li>
                  </ol>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-bold cursor-pointer"
                >
                  Got It
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
