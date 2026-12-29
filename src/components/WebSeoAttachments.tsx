"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, Upload, FileText, Download, Loader2 } from "lucide-react";

interface AttachmentItem {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploaderName: string;
  createdAt: string;
}

const MAX_BYTES = 1 * 1024 * 1024; // 1 MB
const TARGET_COMPRESSED_BYTES = 750 * 1024; // 750 KB target for auto-compressed images

async function compressImageUnder1MB(file: File): Promise<File> {
  // Keep SVGs and already-small PNGs/WebPs/JPEGs untouched so logos stay crisp
  if (file.type === "image/svg+xml" || file.size <= MAX_BYTES) {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;

  let width = bitmap.width;
  let height = bitmap.height;
  const maxDim = 1600;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  let quality = 0.85;
  let blob: Blob | null = null;

  for (let attempt = 0; attempt < 6; attempt++) {
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );

    if (blob && blob.size <= TARGET_COMPRESSED_BYTES) break;
    quality = Math.max(0.45, quality - 0.12);
    width = Math.round(width * 0.82);
    height = Math.round(height * 0.82);
  }

  bitmap.close();
  if (!blob) return file;
  const baseName = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
}

function formatKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function WebSeoAttachments({
  taskId,
  isCompleted,
  attachments,
}: {
  taskId: string;
  isCompleted: boolean;
  attachments: AttachmentItem[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setError(null);
    setUploading(true);

    try {
      let fileToUpload = rawFile;
      if (rawFile.type.startsWith("image/") && rawFile.size > MAX_BYTES) {
        fileToUpload = await compressImageUnder1MB(rawFile);
      }

      if (fileToUpload.size > MAX_BYTES) {
        setError(
          `File is ${(fileToUpload.size / 1024 / 1024).toFixed(2)} MB — max allowed size is 1 MB.`
        );
        setUploading(false);
        return;
      }

      const fd = new FormData();
      fd.append("file", fileToUpload);

      const res = await fetch(`/api/websites-seo/${taskId}/attachments`, {
        method: "POST",
        body: fd,
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Upload failed.");
      } else {
        router.refresh();
      }
    } catch {
      setError("Network error while uploading attachment.");
    } finally {
      setUploading(false);
    }
  };

  const imageAttachments = attachments.filter(
    (a) => a.contentType.startsWith("image/") && a.contentType !== "image/svg+xml"
  );
  const fileAttachments = attachments.filter(
    (a) =>
      !a.contentType.startsWith("image/") || a.contentType === "image/svg+xml"
  );

  return (
    <div className="space-y-2.5 pt-2 border-t border-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-[#0a6c7a]" />
          Attachments &amp; Photos ({attachments.length})
        </div>

        {!isCompleted && (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-[#0a6c7a] border border-indigo-200 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  Attach Photo / File (max 1 MB)
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {imageAttachments.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {imageAttachments.map((img) => {
            const href = `/api/websites-seo/attachments/${img.id}`;
            return (
              <a
                key={img.id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-xl overflow-hidden border border-slate-200 bg-slate-50 hover:border-[#0a6c7a] transition"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={href}
                  alt={img.fileName}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-24 object-cover"
                />
                <div className="px-2 py-1.5 text-[11px] bg-white">
                  <div className="font-semibold text-slate-800 truncate">
                    {img.fileName}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {formatKb(img.sizeBytes)} &bull; {img.uploaderName}
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      )}

      {fileAttachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fileAttachments.map((f) => {
            const href = `/api/websites-seo/attachments/${f.id}`;
            return (
              <a
                key={f.id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs text-slate-700 transition"
              >
                <FileText className="w-3.5 h-3.5 text-[#0a6c7a] shrink-0" />
                <span className="font-semibold truncate max-w-[180px]">
                  {f.fileName}
                </span>
                <span className="text-[10px] text-slate-400">
                  ({formatKb(f.sizeBytes)})
                </span>
                <Download className="w-3 h-3 text-slate-400 shrink-0" />
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
