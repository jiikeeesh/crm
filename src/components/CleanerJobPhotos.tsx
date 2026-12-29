"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Upload,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Trash2,
  X,
  RefreshCw,
} from "lucide-react";
import { ConfirmModal } from "@/components/ConfirmModal";

export interface JobPhotoItem {
  id: string;
  phase: string;
  createdAt: string;
  uploadedByName?: string;
}

const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB hard cap
const TARGET_BYTES = 750 * 1024; // Always compress to <= 750 KB for fast R2 storage

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}

async function compressImageToUnder1MB(
  source: Blob,
  fileName: string
): Promise<File> {
  const img = await loadImageElement(source);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  // Always downscale high-res camera/gallery photos & re-encode as JPEG
  const scaleSteps = [1400, 1100, 850, 640];
  const qualitySteps = [0.76, 0.62, 0.48, 0.35];

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas compression unavailable");
  }

  for (const maxDim of scaleSteps) {
    let w = origW;
    let h = origH;
    if (w > maxDim || h > maxDim) {
      const ratio = maxDim / Math.max(w, h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const q of qualitySteps) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", q)
      );
      if (blob && blob.size <= TARGET_BYTES) {
        const cleanName = fileName.replace(/\.[^.]+$/, "") + ".jpg";
        return new File([blob], cleanName, { type: "image/jpeg" });
      }
    }
  }

  // Final aggressive fallback guaranteed under 1 MB
  const finalBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.25)
  );
  if (!finalBlob || finalBlob.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image could not be compressed under 1 MB.");
  }
  const cleanName = fileName.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([finalBlob], cleanName, { type: "image/jpeg" });
}

export function CleanerJobPhotos({
  jobId,
  photos,
  canUpload,
  canUploadBefore,
  canUploadAfter,
  canManagePhotos = false,
}: {
  jobId: string;
  photos: JobPhotoItem[];
  canUpload: boolean;
  canUploadBefore?: boolean;
  canUploadAfter?: boolean;
  canManagePhotos?: boolean;
}) {
  const allowBefore = canUploadBefore ?? canUpload;
  const allowAfter = canUploadAfter ?? canUpload;
  const router = useRouter();
  const [uploading, setUploading] = useState<"BEFORE" | "AFTER" | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState<JobPhotoItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function confirmDeletePhoto() {
    if (!deletingPhoto) return;
    setDeleting(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/photos/${encodeURIComponent(deletingPhoto.id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not delete photo from R2 storage.");
      } else {
        setStatusMsg("Photo deleted from Cloudflare R2 & database.");
        router.refresh();
      }
    } catch {
      setError("Network error while deleting photo.");
    } finally {
      setDeleting(false);
      setDeletingPhoto(null);
    }
  }

  // Live Camera Modal state
  const [cameraPhase, setCameraPhase] = useState<"BEFORE" | "AFTER" | null>(
    null
  );
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const beforeCamFallbackRef = useRef<HTMLInputElement>(null);
  const beforeFileRef = useRef<HTMLInputElement>(null);
  const afterCamFallbackRef = useRef<HTMLInputElement>(null);
  const afterFileRef = useRef<HTMLInputElement>(null);

  const beforePhotos = photos.filter((p) => p.phase === "BEFORE");
  const afterPhotos = photos.filter((p) => p.phase === "AFTER");

  function stopCameraStream() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }

  useEffect(() => {
    if (!cameraPhase) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    async function startStream() {
      stopCameraStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        // Fallback to native mobile camera input if getUserMedia is unavailable/denied
        const phase = cameraPhase;
        setCameraPhase(null);
        if (phase === "BEFORE") {
          beforeCamFallbackRef.current?.click();
        } else {
          afterCamFallbackRef.current?.click();
        }
      }
    }

    void startStream();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraPhase, facingMode]);

  function openCamera(phase: "BEFORE" | "AFTER") {
    setError(null);
    setStatusMsg(null);
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
    ) {
      setCameraPhase(phase);
    } else if (phase === "BEFORE") {
      beforeCamFallbackRef.current?.click();
    } else {
      afterCamFallbackRef.current?.click();
    }
  }

  async function captureFromLiveCamera() {
    if (!cameraPhase || !videoRef.current) return;
    const video = videoRef.current;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const capturedPhase = cameraPhase;
    setCameraPhase(null);
    stopCameraStream();

    const rawBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9)
    );
    if (!rawBlob) {
      setError("Failed to capture photo from camera.");
      return;
    }

    const rawFile = new File(
      [rawBlob],
      `${jobId}-${capturedPhase.toLowerCase()}-${Date.now()}.jpg`,
      { type: "image/jpeg" }
    );
    await handleUpload(capturedPhase, rawFile);
  }

  async function handleUpload(phase: "BEFORE" | "AFTER", file: File | null) {
    if (!file) return;
    setError(null);
    setStatusMsg(null);
    setUploading(phase);

    try {
      const originalKB = Math.round(file.size / 1024);
      const compressedFile = await compressImageToUnder1MB(file, file.name);
      const compressedKB = Math.round(compressedFile.size / 1024);

      if (compressedFile.size > MAX_UPLOAD_BYTES) {
        setError("Photo must be less than 1 MB.");
        return;
      }

      const fd = new FormData();
      fd.append("phase", phase);
      fd.append("file", compressedFile);

      const res = await fetch(`/api/jobs/${jobId}/photos`, {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Failed to upload photo.");
      } else {
        setStatusMsg(
          `${phase === "BEFORE" ? "Before" : "After"} photo uploaded (${originalKB} KB → ${compressedKB} KB)`
        );
        router.refresh();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not compress or upload photo."
      );
    } finally {
      setUploading(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {statusMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {statusMsg}
        </div>
      )}

      {/* Live In-App Camera Modal */}
      {cameraPhase && (
        <div className="fixed inset-0 z-[100] bg-slate-950/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800 text-white">
              <div className="text-sm font-bold">
                Take {cameraPhase === "BEFORE" ? "Before" : "After"} Photo (
                {jobId})
              </div>
              <button
                type="button"
                onClick={() => setCameraPhase(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                aria-label="Close camera"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative bg-black aspect-[4/3] w-full">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) =>
                    m === "environment" ? "user" : "environment"
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Flip
              </button>

              <button
                type="button"
                onClick={() => void captureFromLiveCamera()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Capture &amp; Save
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* BEFORE CLEANING PHOTOS */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#0a6c7a]" />
              1. Before Cleaning ({beforePhotos.length})
            </span>
            {beforePhotos.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                <CheckCircle2 className="w-3 h-3" />
                Ready
              </span>
            ) : (
              <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                Required
              </span>
            )}
          </div>

          {allowBefore && (
            <div className="flex flex-wrap gap-1.5">
              <input
                ref={beforeCamFallbackRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void handleUpload("BEFORE", e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
              <input
                ref={beforeFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handleUpload("BEFORE", e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploading !== null}
                onClick={() => openCamera("BEFORE")}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploading === "BEFORE" ? "Compressing..." : "Take Photo"}
              </button>
              <button
                type="button"
                disabled={uploading !== null}
                onClick={() => beforeFileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload
              </button>
            </div>
          )}

          {beforePhotos.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              {beforePhotos.map((p) => (
                <div
                  key={p.id}
                  className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200 bg-white"
                >
                  <a
                    href={`/api/photos/${p.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full h-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/photos/${p.id}`}
                      alt={`Before ${jobId}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </a>
                  {canManagePhotos && (
                    <div className="absolute top-1 right-1 flex items-center gap-1">
                      <a
                        href={`/api/photos/${p.id}?download=1`}
                        download
                        title="Download photo"
                        className="p-1 rounded-md bg-slate-900/80 hover:bg-[#0a6c7a] text-white shadow-sm"
                      >
                        <Download className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setDeletingPhoto(p)}
                        title="Delete photo from R2 storage"
                        className="p-1 rounded-md bg-slate-900/80 hover:bg-rose-600 text-white shadow-sm cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AFTER CLEANING PHOTOS */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
              2. After Cleaning ({afterPhotos.length})
            </span>
            {afterPhotos.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                <CheckCircle2 className="w-3 h-3" />
                Ready
              </span>
            ) : (
              <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                Required
              </span>
            )}
          </div>

          {allowAfter ? (
            <div className="flex flex-wrap gap-1.5">
              <input
                ref={afterCamFallbackRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void handleUpload("AFTER", e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
              <input
                ref={afterFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handleUpload("AFTER", e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={uploading !== null}
                onClick={() => openCamera("AFTER")}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploading === "AFTER" ? "Compressing..." : "Take Photo"}
              </button>
              <button
                type="button"
                disabled={uploading !== null}
                onClick={() => afterFileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload
              </button>
            </div>
          ) : allowBefore ? (
            <div className="text-[11px] text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg px-2.5 py-2">
              Upload your <strong>Before Cleaning</strong> photo and tap{" "}
              <strong>Start Cleaning</strong> to unlock After photos.
            </div>
          ) : null}

          {afterPhotos.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              {afterPhotos.map((p) => (
                <div
                  key={p.id}
                  className="relative group aspect-square rounded-lg overflow-hidden border border-slate-200 bg-white"
                >
                  <a
                    href={`/api/photos/${p.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full h-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/photos/${p.id}`}
                      alt={`After ${jobId}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </a>
                  {canManagePhotos && (
                    <div className="absolute top-1 right-1 flex items-center gap-1">
                      <a
                        href={`/api/photos/${p.id}?download=1`}
                        download
                        title="Download photo"
                        className="p-1 rounded-md bg-slate-900/80 hover:bg-[#0a6c7a] text-white shadow-sm"
                      >
                        <Download className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setDeletingPhoto(p)}
                        title="Delete photo from R2 storage"
                        className="p-1 rounded-md bg-slate-900/80 hover:bg-rose-600 text-white shadow-sm cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deletingPhoto)}
        title="Delete Photo Permanently?"
        description={`This will permanently remove this ${deletingPhoto?.phase?.toLowerCase() || ""} photo (${deletingPhoto?.id || ""}) from Cloudflare R2 storage and the database. This action cannot be undone.`}
        confirmLabel="Delete from R2"
        variant="danger"
        loading={deleting}
        onConfirm={() => void confirmDeletePhoto()}
        onCancel={() => !deleting && setDeletingPhoto(null)}
      />
    </div>
  );
}
