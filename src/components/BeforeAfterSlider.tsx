"use client";

import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

export interface BeforeAfterPhotoItem {
  id: string;
  phase: string;
  createdAt: string;
}

export function BeforeAfterSlider({
  photos,
}: {
  photos: BeforeAfterPhotoItem[];
}) {
  const beforePhotos = photos.filter((p) => p.phase === "BEFORE");
  const afterPhotos = photos.filter((p) => p.phase === "AFTER");

  const [position, setPosition] = useState(50);
  const [beforeIdx, setBeforeIdx] = useState(0);
  const [afterIdx, setAfterIdx] = useState(0);

  if (beforePhotos.length === 0 || afterPhotos.length === 0) {
    return null;
  }

  const beforePhoto = beforePhotos[Math.min(beforeIdx, beforePhotos.length - 1)];
  const afterPhoto = afterPhotos[Math.min(afterIdx, afterPhotos.length - 1)];

  return (
    <div className="space-y-2.5 pb-4 border-b border-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-[#07222b] flex items-center gap-1.5">
          <MoveHorizontal className="w-4 h-4 text-[#0a6c7a]" />
          Interactive Before / After Comparison
        </div>
        {(beforePhotos.length > 1 || afterPhotos.length > 1) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {beforePhotos.length > 1 && (
              <label className="flex items-center gap-1 text-slate-600">
                Before:
                <select
                  value={beforeIdx}
                  onChange={(e) => setBeforeIdx(Number(e.target.value))}
                  className="px-2 py-0.5 border border-slate-200 rounded-md bg-white text-xs"
                >
                  {beforePhotos.map((p, i) => (
                    <option key={p.id} value={i}>
                      Photo #{i + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {afterPhotos.length > 1 && (
              <label className="flex items-center gap-1 text-slate-600">
                After:
                <select
                  value={afterIdx}
                  onChange={(e) => setAfterIdx(Number(e.target.value))}
                  className="px-2 py-0.5 border border-slate-200 rounded-md bg-white text-xs"
                >
                  {afterPhotos.map((p, i) => (
                    <option key={p.id} value={i}>
                      Photo #{i + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Draggable Split Comparison Container */}
      <div className="relative w-full aspect-[16/10] max-h-[380px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 select-none shadow-xs">
        {/* AFTER image (full base layer) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/photos/${afterPhoto.id}`}
          alt="After cleaning"
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* BEFORE image (clipped to left `position%`) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/photos/${beforePhoto.id}`}
            alt="Before cleaning"
            loading="lazy"
            decoding="async"
            draggable={false}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Corner labels */}
        <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-[#07222b]/80 text-[#f5b841] text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-xs">
          Before
        </span>
        <span className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-full bg-emerald-600/90 text-white text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-xs">
          After
        </span>

        {/* Divider Line + Handle */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)] pointer-events-none"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0a6c7a] border-2 border-white text-[#f5b841] shadow-lg flex items-center justify-center">
            <MoveHorizontal className="w-4 h-4" />
          </div>
        </div>

        {/* Accessible Range Input Overlay for smooth mouse & touch scrubbing */}
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          aria-label="Compare before and after cleaning photos"
          onChange={(e) => setPosition(Number(e.target.value))}
          className="absolute inset-0 z-20 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
    </div>
  );
}
