import { Check } from "lucide-react";

export interface StepItem {
  label: string;
  shortLabel?: string;
}

export function StepProgressBar({
  steps,
  currentIndex,
  title,
  rightSlot,
}: {
  steps: StepItem[];
  currentIndex: number;
  title?: string;
  rightSlot?: React.ReactNode;
}) {
  const clamped = Math.max(0, Math.min(currentIndex, steps.length - 1));

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      {(title || rightSlot) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {title}{" "}
              <span className="text-[#0a6c7a]">
                ({clamped + 1} / {steps.length})
              </span>
            </h2>
          )}
          {rightSlot}
        </div>
      )}

      {/* Connected Steps Bar (Pagination Style #8: Steps) */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-start min-w-[460px]">
          {steps.map((step, idx) => {
            const isDone = idx < clamped;
            const isCurrent = idx === clamped;
            const isLast = idx === steps.length - 1;
            return (
              <div key={step.label} className="flex-1 flex flex-col items-center">
                <div className="w-full flex items-center">
                  {/* Left connector */}
                  <div
                    className={`flex-1 h-[2px] ${
                      idx === 0
                        ? "bg-transparent"
                        : isDone || isCurrent
                          ? "bg-[#0a6c7a]"
                          : "border-t-2 border-dashed border-slate-300 bg-transparent"
                    }`}
                  />

                  {/* Circle node */}
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 transition ${
                      isCurrent
                        ? "bg-[#0a6c7a] text-white ring-4 ring-[#0a6c7a]/20 shadow-sm"
                        : isDone
                          ? "bg-[#e9f6f8] text-[#0a6c7a] border-2 border-[#0a6c7a]"
                          : "bg-white text-slate-400 border-2 border-dashed border-slate-300"
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </div>

                  {/* Right connector */}
                  <div
                    className={`flex-1 h-[2px] ${
                      isLast
                        ? "bg-transparent"
                        : isDone
                          ? "bg-[#0a6c7a]"
                          : "border-t-2 border-dashed border-slate-300 bg-transparent"
                    }`}
                  />
                </div>

                <div
                  className={`mt-2 text-[11px] text-center px-1 leading-tight ${
                    isCurrent
                      ? "font-bold text-[#07222b]"
                      : isDone
                        ? "font-semibold text-[#0a6c7a]"
                        : "font-medium text-slate-400"
                  }`}
                >
                  {step.shortLabel || step.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
