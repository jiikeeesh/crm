import Link from "next/link";
import { requirePagePermission } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { SeoIntelligenceHub } from "@/components/SeoIntelligenceHub";
import { SydneyClockPill } from "@/components/SydneyClockPill";
import { ArrowLeft, Search } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SeoPage() {
  const user = await requirePagePermission("seo:hub");
  const isDesign = user.groups.includes("DESIGN");

  return (
    <AppShell user={user} activePath="/seo">
      <div className="space-y-6">
        {/* Branded SEO Section Header */}
        <div className="rounded-2xl overflow-hidden bg-gradient-to-r from-[#07222b] via-[#0a3c48] to-[#0a6c7a] text-white border border-[#124857] shadow-sm">
          <div className="h-1 bg-gradient-to-r from-[#f5b841] via-[#e89c1e] to-[#f5b841]" />
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f5b841]/15 border border-[#f5b841]/40 text-[#f5b841] text-[11px] font-bold uppercase tracking-wide">
                  <Search className="w-3 h-3" />
                  Design &amp; Growth SEO
                </span>
                <SydneyClockPill variant="dark" />
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                SEO &amp; Google Search Console
              </h1>
              <p className="text-xs sm:text-sm text-[#cdeaf0]/85">
                Live Google Search Console metrics, striking-distance keyword
                opportunities, SERP snippet tester, and Sydney local SEO
                checklist.
              </p>
            </div>

            {isDesign && (
              <Link
                href="/designer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Designer Dashboard
              </Link>
            )}
          </div>
        </div>

        <SeoIntelligenceHub returnPath="/seo" />
      </div>
    </AppShell>
  );
}
