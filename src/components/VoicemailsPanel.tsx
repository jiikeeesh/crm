"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  CheckCircle2,
  Phone,
  Plus,
  Trash2,
  Upload,
  Voicemail,
} from "lucide-react";

export interface VoicemailRow {
  id: string;
  leadId: string | null;
  source: string;
  callerName: string;
  callerPhone: string;
  contentType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  notes: string | null;
  uploadedByName: string;
  formattedDate: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VoicemailsPanel({
  initialVoicemails,
  canDelete,
}: {
  initialVoicemails: VoicemailRow[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<VoicemailRow[]>(initialVoicemails);
  const [showUpload, setShowUpload] = useState(false);
  const [callerName, setCallerName] = useState("");
  const [callerPhone, setCallerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [deletingItem, setDeletingItem] = useState<VoicemailRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select an audio file (.wav, .mp3, .m4a, .ogg).");
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.set("callerName", callerName.trim() || "Voicemail Caller");
      fd.set("callerPhone", callerPhone.trim() || "Unknown");
      if (notes.trim()) fd.set("notes", notes.trim());
      fd.set("file", file);

      const res = await fetch("/api/voicemails", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not upload voicemail.");
      } else {
        setNotice("Voicemail saved permanently to CRM storage.");
        setCallerName("");
        setCallerPhone("");
        setNotes("");
        setFile(null);
        setShowUpload(false);
        router.refresh();
      }
    } catch {
      setError("Network error while uploading voicemail.");
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/voicemails/${encodeURIComponent(deletingItem.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not delete voicemail.");
      } else {
        setItems((prev) => prev.filter((v) => v.id !== deletingItem.id));
        setNotice(`Deleted voicemail ${deletingItem.id} from CRM & R2 storage.`);
        router.refresh();
      }
    } catch {
      setError("Network error while deleting voicemail.");
    } finally {
      setDeleting(false);
      setDeletingItem(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Voicemail className="w-4 h-4 text-[#0a6c7a]" />
          <h2 className="text-sm font-bold text-slate-900">
            Saved Voicemails &amp; Archived Call Audio ({items.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setShowUpload((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0a6c7a] hover:bg-[#085864] text-white text-xs font-semibold cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          {showUpload ? "Close Upload" : "Upload Voicemail"}
        </button>
      </div>

      {error && (
        <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="mx-5 mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {notice}
        </div>
      )}

      {showUpload && (
        <form
          onSubmit={handleUpload}
          className="m-5 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
        >
          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[#0a6c7a]" />
            Save Voicemail Audio Permanently to CRM (Cloudflare R2)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={callerName}
              onChange={(e) => setCallerName(e.target.value)}
              placeholder="Caller Name *"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              required
              value={callerPhone}
              onChange={(e) => setCallerPhone(e.target.value)}
              placeholder="Caller Phone (auto-links Lead) *"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <input
              type="file"
              required
              accept="audio/*,.wav,.mp3,.m4a,.ogg"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-[#e9f6f8] file:text-[#07222b] file:font-semibold"
            />
          </div>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Voicemail summary / notes / callback instructions (optional)..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-4 py-1.5 rounded-lg bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {uploading ? "Uploading..." : "Save Voicemail"}
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 space-y-1">
          <div className="font-semibold text-slate-700">
            No voicemails or archived recordings saved yet
          </div>
          <p>
            Click <strong>Upload Voicemail</strong> above to store a voicemail
            from <span className="font-mono">Sales@squeakykleaners.com.au</span>,
            or click <strong>Save to CRM</strong> on any Techom call recording.
            Sales, Admin, and Developer can listen here anytime.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {items.map((vm) => (
            <div key={vm.id} className="p-4 space-y-2.5 hover:bg-slate-50/50">
              <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-[#0a6c7a]">
                      {vm.id}
                    </span>
                    <span className="font-bold text-slate-900">
                      {vm.callerName}
                    </span>
                    <span className="font-mono text-slate-600 flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-400" />
                      {vm.callerPhone}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {vm.source === "TECHOM_RECORDING"
                        ? "Archived Call"
                        : vm.source === "VOICEMAIL_EMAIL"
                          ? "Auto Voicemail"
                          : "Voicemail"}
                    </span>
                    {vm.leadId && (
                      <Link
                        href={`/leads/${vm.leadId}`}
                        className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold hover:underline"
                      >
                        Lead {vm.leadId}
                      </Link>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Saved by {vm.uploadedByName} • {vm.formattedDate} •{" "}
                    {formatBytes(vm.sizeBytes)}
                    {vm.durationSeconds ? ` • ${vm.durationSeconds}s` : ""}
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeletingItem(vm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                )}
              </div>

              {vm.notes && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {vm.notes}
                </p>
              )}

              <audio
                controls
                preload="none"
                src={`/api/voicemails/${encodeURIComponent(vm.id)}`}
                className="w-full h-9"
              />
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletingItem)}
        title={`Delete Voicemail ${deletingItem?.id || ""}?`}
        description={`This will permanently remove the audio file (${deletingItem?.callerName || ""} — ${deletingItem?.callerPhone || ""}) from both Cloudflare R2 storage and your CRM. This cannot be undone.`}
        confirmLabel="Delete Voicemail"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => !deleting && setDeletingItem(null)}
      />
    </div>
  );
}
