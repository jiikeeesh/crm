import { cookies } from "next/headers";

export default async function Loading() {
  const cookieStore = await cookies();
  const isCollapsed = cookieStore.get("sk_sidebar_collapsed")?.value === "1";

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#f3f8f8]">
      {/* Top animated progress indicator */}
      <div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 z-[120] h-[3px] bg-[#0a6c7a]/20 overflow-hidden pointer-events-none"
      >
        <div className="h-full w-2/3 bg-gradient-to-r from-[#0a6c7a] via-[#f5b841] to-[#0a6c7a] crm-nav-progress" />
      </div>

      {/* Matches exact current sidebar width so it never snaps or slides */}
      <div
        className={`hidden md:block shrink-0 bg-[#07222b] border-r border-[#123d4a] ${
          isCollapsed ? "w-[74px]" : "w-64"
        }`}
      />

      {/* Fast skeleton content */}
      <div className="flex-1 min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7 space-y-5">
        <div className="h-24 rounded-2xl bg-gradient-to-r from-[#07222b]/15 via-[#0a6c7a]/10 to-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="h-28 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
          <div className="h-28 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
          <div className="h-28 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
        </div>
        <div className="h-64 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
      </div>
    </div>
  );
}
