import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

function buildPageRange(current: number, total: number): (number | "dots")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "dots")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("dots");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("dots");
  pages.push(total);
  return pages;
}

export function PillPagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  makeHref,
}: {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  makeHref: (page: number) => string;
}) {
  if (totalPages <= 1) return null;

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, currentPage * pageSize);
  const range = buildPageRange(currentPage, totalPages);

  return (
    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
      <div className="text-xs text-slate-500">
        Showing{" "}
        <strong className="text-slate-800">
          {startItem}–{endItem}
        </strong>{" "}
        of <strong className="text-slate-800">{totalItems}</strong>
      </div>

      {/* Pills Pagination (Style #2) */}
      <nav
        aria-label="Pagination"
        className="inline-flex items-center gap-1"
      >
        {currentPage > 1 ? (
          <Link
            href={makeHref(currentPage - 1)}
            aria-label="Previous page"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </Link>
        ) : (
          <span className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-300">
            <ChevronLeft className="w-4 h-4" />
          </span>
        )}

        {range.map((item, idx) =>
          item === "dots" ? (
            <span
              key={`dots-${idx}`}
              className="px-1.5 text-xs text-slate-400 select-none"
            >
              …
            </span>
          ) : item === currentPage ? (
            <span
              key={item}
              aria-current="page"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-xs font-bold bg-[#0a6c7a] text-white shadow-sm ring-2 ring-[#0a6c7a]/20"
            >
              {item}
            </span>
          ) : (
            <Link
              key={item}
              href={makeHref(item)}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-xs font-semibold text-slate-600 bg-white border border-slate-200/80 hover:border-[#0a6c7a]/40 hover:text-[#0a6c7a] transition"
            >
              {item}
            </Link>
          )
        )}

        {currentPage < totalPages ? (
          <Link
            href={makeHref(currentPage + 1)}
            aria-label="Next page"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </Link>
        ) : (
          <span className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-300">
            <ChevronRight className="w-4 h-4" />
          </span>
        )}
      </nav>
    </div>
  );
}
