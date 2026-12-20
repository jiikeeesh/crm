"use client";

import { useMemo, useState } from "react";
import { ConfirmModal } from "@/components/ConfirmModal";
import {
  CheckCircle2,
  Mail,
  Send,
  ShieldCheck,
  User,
  Users,
  AlertTriangle,
} from "lucide-react";

export interface StaffMailRecipient {
  id: string;
  name: string;
  email: string;
  staffCode: string | null;
  roles: string[];
}

const ROLE_OPTIONS: { id: string; label: string }[] = [
  { id: "OWNER", label: "Admin / Owner" },
  { id: "MANAGER", label: "Manager" },
  { id: "SALES_REP", label: "Sales Rep" },
  { id: "CLEANER", label: "Cleaner" },
  { id: "DESIGN", label: "Design" },
  { id: "DEVELOPER", label: "Developer" },
];

export function StaffMailPanel({
  eligibleStaff,
  excludedInactiveCount,
  excludedPendingPasswordCount,
  isDeveloper,
}: {
  eligibleStaff: StaffMailRecipient[];
  excludedInactiveCount: number;
  excludedPendingPasswordCount: number;
  isDeveloper: boolean;
}) {
  const [mode, setMode] = useState<"ALL" | "ROLES" | "SINGLE">("ALL");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>(
    eligibleStaff[0]?.id || ""
  );
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    sentCount: number;
    totalTargeted: number;
    failedRecipients: { email: string; reason: string }[];
  } | null>(null);

  const visibleRoles = useMemo(
    () => ROLE_OPTIONS.filter((r) => isDeveloper || r.id !== "DEVELOPER"),
    [isDeveloper]
  );

  const countByRole = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of visibleRoles) {
      map.set(
        r.id,
        eligibleStaff.filter((u) => u.roles.includes(r.id)).length
      );
    }
    return map;
  }, [eligibleStaff, visibleRoles]);

  const matchedRecipients = useMemo(() => {
    if (mode === "ALL") return eligibleStaff;
    if (mode === "ROLES") {
      if (selectedRoles.length === 0) return [];
      return eligibleStaff.filter((u) =>
        u.roles.some((r) => selectedRoles.includes(r))
      );
    }
    return eligibleStaff.filter((u) => u.id === selectedUserId);
  }, [mode, eligibleStaff, selectedRoles, selectedUserId]);

  const toggleRole = (roleId: string) => {
    setSelectedRoles((prev) =>
      prev.includes(roleId)
        ? prev.filter((r) => r !== roleId)
        : [...prev, roleId]
    );
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!subject.trim()) {
      setError("Please enter an email subject.");
      return;
    }
    if (!message.trim()) {
      setError("Please write a message to send.");
      return;
    }
    if (matchedRecipients.length === 0) {
      setError("No eligible employees selected.");
      return;
    }

    setConfirmOpen(true);
  };

  const executeSend = async () => {
    setSending(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/staff-mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          roles: selectedRoles,
          userId: selectedUserId,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        sentCount?: number;
        totalTargeted?: number;
        failedRecipients?: { email: string; reason: string }[];
      };
      if (!res.ok) {
        setError(data.error || "Failed to send staff email.");
      } else {
        setResult({
          sentCount: data.sentCount || 0,
          totalTargeted: data.totalTargeted || 0,
          failedRecipients: data.failedRecipients || [],
        });
        if ((data.sentCount || 0) > 0) {
          setSubject("");
          setMessage("");
        }
      }
    } catch {
      setError("Network error while sending staff email.");
    } finally {
      setSending(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left 2 Columns: Composer */}
      <form
        onSubmit={handleRequestSend}
        className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0a6c7a]" />
              Compose Staff Email
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Emails send from <strong>no-reply@squeakycrm.com</strong> only to{" "}
              <strong>active employees</strong> who have already changed their
              temporary password.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            Functional Staff Only ({eligibleStaff.length})
          </span>
        </div>

        {/* Audience Mode Tabs */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            1. Choose Recipients
          </label>
          <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode("ALL")}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold cursor-pointer transition ${
                mode === "ALL"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              All Staff ({eligibleStaff.length})
            </button>
            <button
              type="button"
              onClick={() => setMode("ROLES")}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold cursor-pointer transition ${
                mode === "ROLES"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              By Role
            </button>
            <button
              type="button"
              onClick={() => setMode("SINGLE")}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold cursor-pointer transition ${
                mode === "SINGLE"
                  ? "bg-[#0a6c7a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Single Employee
            </button>
          </div>
        </div>

        {/* Role Checkboxes */}
        {mode === "ROLES" && (
          <div className="p-4 rounded-xl bg-[#f3f8f8] border border-[#cde0e3] space-y-2.5">
            <div className="text-xs font-bold text-[#07222b]">
              Select one or more roles:
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleRoles.map((role) => {
                const active = selectedRoles.includes(role.id);
                const cnt = countByRole.get(role.id) || 0;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => toggleRole(role.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                      active
                        ? "bg-[#0a6c7a] text-white border-[#0a6c7a]"
                        : "bg-white text-slate-700 border-slate-300 hover:border-[#0a6c7a]"
                    }`}
                  >
                    <span>{role.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Single Employee Selector */}
        {mode === "SINGLE" && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Select Active &amp; Functional Employee
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            >
              {eligibleStaff.length === 0 ? (
                <option value="">No eligible employees available</option>
              ) : (
                eligibleStaff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.roles.join(", ")}) — {u.email}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Subject & Message */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              2. Subject *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Updated Weekend Roster & Cleaning Checklist"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              3. Message *
            </label>
            <textarea
              rows={7}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your announcement or instructions for the team..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
            />
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {result && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Sent to {result.sentCount} of {result.totalTargeted} functional
              employee{result.totalTargeted === 1 ? "" : "s"} (from
              no-reply@squeakycrm.com).
            </div>
            {result.failedRecipients.length > 0 && (
              <div className="text-rose-700 pt-1">
                Failed ({result.failedRecipients.length}):{" "}
                {result.failedRecipients
                  .map((f) => `${f.email} (${f.reason})`)
                  .join(", ")}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            Will email{" "}
            <strong className="text-[#0a6c7a]">
              {matchedRecipients.length}
            </strong>{" "}
            functional employee{matchedRecipients.length === 1 ? "" : "s"} +
            post an in-app alert.
          </div>
          <button
            type="submit"
            disabled={sending || matchedRecipients.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {sending
              ? "Sending Emails..."
              : `Send Email (${matchedRecipients.length})`}
          </button>
        </div>
      </form>

      {/* Right Column: Live Recipient Preview & Eligibility Info */}
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Recipient Preview ({matchedRecipients.length})
            </h3>
            <span className="text-[10px] font-semibold text-[#0a6c7a] bg-[#e9f6f8] px-2 py-0.5 rounded-full">
              Active + Password Set
            </span>
          </div>

          {matchedRecipients.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              {mode === "ROLES"
                ? "Select one or more roles on the left to preview recipients."
                : "No functional employees match this selection."}
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
              {matchedRecipients.map((u) => (
                <div key={u.id} className="px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">
                      {u.name}
                    </span>
                    <span className="text-[10px] font-semibold text-[#0a6c7a] bg-[#f3f8f8] px-1.5 py-0.5 rounded">
                      {u.roles.join(", ")}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {u.email}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {(excludedInactiveCount > 0 || excludedPendingPasswordCount > 0) && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              Automatically Skipped Accounts
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-800">
              {excludedPendingPasswordCount > 0 && (
                <li>
                  <strong>{excludedPendingPasswordCount}</strong> account(s)
                  have not changed their temporary password yet.
                </li>
              )}
              {excludedInactiveCount > 0 && (
                <li>
                  <strong>{excludedInactiveCount}</strong> account(s) are
                  inactive.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title={`Send Staff Email to ${matchedRecipients.length} Employee${matchedRecipients.length === 1 ? "" : "s"}?`}
        description={`Subject: "${subject.trim()}" — This will send from no-reply@squeakycrm.com to ${matchedRecipients.length} active, functional employee(s) and post an in-app CRM alert.`}
        confirmLabel={`Send to ${matchedRecipients.length}`}
        variant="primary"
        loading={sending}
        onConfirm={() => void executeSend()}
        onCancel={() => !sending && setConfirmOpen(false)}
      />
    </div>
  );
}
