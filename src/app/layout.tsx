import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SparkleClean Operations CRM",
  description:
    "RBAC-protected Cleaning Business CRM with D1 relational database, $100 deposit booking gate, cleaner dispatch, and cash reconciliation.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
