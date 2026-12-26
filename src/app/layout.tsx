import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Squeaky Kleaners Operations CRM",
  description:
    "Squeaky Kleaners Australia CRM — RBAC-protected leads pipeline, $100 deposit booking gate, cleaner dispatch, and cash reconciliation.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Squeaky CRM",
  },
  formatDetection: {
    telephone: true,
  },
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#07222b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className="h-full antialiased">
      <body className="min-h-[100dvh] flex flex-col bg-[#f3f8f8] text-[#1e293b] font-sans">
        {children}
      </body>
    </html>
  );
}
