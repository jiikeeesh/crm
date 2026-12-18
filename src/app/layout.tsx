import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Squeaky Kleaners Operations CRM",
  description:
    "Squeaky Kleaners Australia CRM — RBAC-protected leads pipeline, $100 deposit booking gate, cleaner dispatch, and cash reconciliation.",
  manifest: "/manifest.json",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#f0f5fa] text-[#1e293b] font-sans">
        {children}
      </body>
    </html>
  );
}
