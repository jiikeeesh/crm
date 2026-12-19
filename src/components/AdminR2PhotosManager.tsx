"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  CheckSquare,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Search,
  Square,
  Trash2,
} from "lucide-react";

export interface AdminR2PhotoRow {
  id: string;
  jobId: string;
  phase: string;
  r2Key: string;
  createdAt: string;
  formattedDate: string;
  uploadedByName: string;
  customerName: string;
  serviceType: string;
  serviceAddress: string;
}

export function AdminR2PhotosManager({
  photos,
}: {
  photos: AdminR2PhotoRow[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<"ALL" | "BEFORE" | "AFTER">(
    "ALL"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmMode, setConfirmMode] = useState<
    null | { type: "SINGLE"; photo: AdminR2PhotoRow } | { type: "BULK" }
  >(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (phaseFilter !== "ALL" && p.phase !== phaseFilter) return false;
      if (!q) return true;
      return (
        p.jobId.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.serviceType.toLowerCase().includes(q) ||
        p.serviceAddress.toLowerCase().includes(q) ||
        p.uploadedByName.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [photos, search, phaseFilter]);

  const filteredIds = useMemo(() => filtered.map((p) => p.id), [filtered]);
  const allFilteredSelected =
    filteredIds.length > 0 &&
    filteredIds.every((id) => selectedIds.includes(id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const executeDelete = async () => {
    if (!confirmMode) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      if (confirmMode.type === "SINGLE") {
        const res = await fetch(
          `/api/photos/${encodeURIComponent(confirmMode.photo.id)}`,
          { method: "DELETE" }
        );
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Could not delete photo from R2.");
        } else {
          setSelectedIds((prev) =>
            prev.filter((id) => id !== confirmMode.photo.id)
          );
          setNotice(
            `Deleted ${confirmMode.photo.id} from Cloudflare R2 & database.`
          );
          router.refresh();
        }
      } else {
        const res = await fetch("/api/photos/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photoIds: selectedIds }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          deletedCount?: number;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          setError(data.error || "Could not bulk-delete photos from R2.");
        } else {
          setSelectedIds([]);
          setNotice(
            `Deleted ${data.deletedCount || 0} photo(s) from Cloudflare R2 & database.`
          );
          router.refresh();
        }
      }
    } catch {
      setError("Network error while deleting from Cloudflare R2.");
    } finally {
      setBusy(false);
      setConfirmMode(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#0a6c7a]" />
              Cloudflare R2 Cleaner Photos ({photos.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              View, download, or permanently delete cleaner Before &amp; After
              photos from Cloudflare R2 storage across all jobs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                {allFilteredSelected ? (
                  <>
                    <CheckSquare className="w-3.5 h-3.5 text-[#0a6c7a]" />
                    Deselect All
                  </>
                ) : (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    Select All ({filtered.length})
                  </>
                )}
              </button>
            )}
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmMode({ type: "BULK" })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedIds.length}) from R2
              </button>
            )}
          </div>
        </div>

        {/* Search & Phase Filter */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Job ID, customer, address, service, or cleaner..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
            />
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(["ALL", "BEFORE", "AFTER"] as const).map((phase) => (
              <button
                key={phase}
                type="button"
                onClick={() => setPhaseFilter(phase)}
                className={`px-3 py-1 text-xs font-semibold rounded-lg cursor-pointer transition ${
                  phaseFilter === phase
                    ? "bg-[#0a6c7a] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {phase === "ALL"
                  ? "All"
                  : phase === "BEFORE"
                    ? "Before"
                    : "After"}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            {notice}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
            No cleaner photos found in Cloudflare R2 storage.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((photo) => {
              const isSelected = selectedIds.includes(photo.id);
              return (
                <div
                  key={photo.id}
                  className={`rounded-xl border overflow-hidden bg-white flex flex-col transition ${
                    isSelected
                      ? "border-[#0a6c7a] ring-2 ring-[#0a6c7a]/20"
                      : "border-slate-200"
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    <a
                      href={`/api/photos/${photo.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block w-full h-full"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/photos/${photo.id}`}
                        alt={`${photo.phase} ${photo.jobId}`}
                        className="w-full h-full object-cover"
                      />
                    </a>
                    <button
                      type="button"
                      onClick={() => toggleSelect(photo.id)}
                      aria-label={`Select photo ${photo.id}`}
                      className={`absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center shadow-sm cursor-pointer ${
                        isSelected
                          ? "bg-[#0a6c7a] text-white"
                          : "bg-white/90 text-slate-700 hover:bg-white"
                      }`}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <span
                      className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs ${
                        photo.phase === "AFTER"
                          ? "bg-emerald-600 text-white"
                          : "bg-[#07222b] text-[#f5b841]"
                      }`}
                    >
                      {photo.phase}
                    </span>
                  </div>

                  <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/jobs/${photo.jobId}`}
                          className="font-mono text-xs font-bold text-[#0a6c7a] hover:underline inline-flex items-center gap-1"
                        >
                          {photo.jobId}
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                        <span className="font-mono text-[10px] text-slate-400">
                          {photo.id}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {photo.customerName} &bull; {photo.serviceType}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {photo.serviceAddress}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        By {photo.uploadedByName} &bull; {photo.formattedDate}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5">
                      <a
                        href={`/api/photos/${photo.id}?download=1`}
                        download
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmMode({ type: "SINGLE", photo })
                        }
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-semibold cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmMode)}
        title={
          confirmMode?.type === "BULK"
            ? `Delete ${selectedIds.length} Photo(s) from Cloudflare R2?`
            : "Delete Photo from Cloudflare R2?"
        }
        description={
          confirmMode?.type === "BULK"
            ? `This will permanently remove ${selectedIds.length} selected cleaner photo(s) from Cloudflare R2 storage and the database. This action cannot be undone.`
            : `This will permanently remove ${confirmMode?.photo.phase.toLowerCase() || ""} photo ${confirmMode?.photo.id || ""} (${confirmMode?.photo.jobId || ""}) from Cloudflare R2 storage and the database. This action cannot be undone.`
        }
        confirmLabel={
          confirmMode?.type === "BULK"
            ? `Delete ${selectedIds.length} from R2`
            : "Delete from R2"
        }
        variant="danger"
        loading={busy}
        onConfirm={() => void executeDelete()}
        onCancel={() => !busy && setConfirmMode(null)}
      />
    </div>
  );
}
