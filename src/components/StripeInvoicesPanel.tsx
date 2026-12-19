"use client";

import { useCallback, useEffect, useState } from "react";
import type { StripeInvoiceSummary } from "@/lib/stripe-invoices";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Mail,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  PAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  OPEN: "bg-amber-100 text-amber-800 border-amber-200",
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  VOID: "bg-rose-100 text-rose-700 border-rose-200",
  UNCOLLECTIBLE: "bg-rose-100 text-rose-700 border-rose-200",
};

export function StripeInvoicesPanel({
  jobId,
  leadId,
  defaultCustomerName,
  defaultCustomerEmail,
  defaultCustomerPhone,
  compact = false,
}: {
  jobId?: string | null;
  leadId?: string | null;
  defaultCustomerName?: string | null;
  defaultCustomerEmail?: string | null;
  defaultCustomerPhone?: string | null;
  compact?: boolean;
}) {
  const [invoices, setInvoices] = useState<StripeInvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [importId, setImportId] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Active send drawer for a selected invoice
  const [sendingFor, setSendingFor] = useState<StripeInvoiceSummary | null>(
    null
  );
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [chEmail, setChEmail] = useState(true);
  const [chWhatsapp, setChWhatsapp] = useState(false);
  const [chSms, setChSms] = useState(false);
  const [chStripe, setChStripe] = useState(false);
  const [sending, setSending] = useState(false);

  const fetchInvoicesData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set("status", statusFilter);
    if (jobId) qs.set("jobId", jobId);
    if (defaultCustomerEmail) qs.set("email", defaultCustomerEmail);

    const res = await fetch(`/api/stripe/invoices?${qs.toString()}`, {
      cache: "no-store",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      invoices?: StripeInvoiceSummary[];
      error?: string;
    };
    return { ok: res.ok && Boolean(data.ok), data };
  }, [statusFilter, jobId, defaultCustomerEmail]);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await fetchInvoicesData();
      if (!ok) {
        setError(data.error || "Could not load invoices from Stripe.");
        setInvoices([]);
      } else {
        setInvoices(data.invoices || []);
      }
    } catch {
      setError("Network error while loading Stripe invoices.");
    } finally {
      setLoading(false);
    }
  }, [fetchInvoicesData]);

  useEffect(() => {
    let active = true;
    fetchInvoicesData()
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data.error || "Could not load invoices from Stripe.");
          setInvoices([]);
        } else {
          setError(null);
          setInvoices(data.invoices || []);
        }
      })
      .catch(() => {
        if (active) {
          setError("Network error while loading Stripe invoices.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchInvoicesData]);

  const handleImportById = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = importId.trim();
    if (!cleanId) return;
    setImporting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(
        `/api/stripe/invoices?invoiceId=${encodeURIComponent(cleanId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        invoices?: StripeInvoiceSummary[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.invoices?.length) {
        setError(data.error || "Invoice not found in Stripe.");
        return;
      }
      const imported = data.invoices[0];
      setInvoices((prev) => [
        imported,
        ...prev.filter((item) => item.id !== imported.id),
      ]);
      setImportId("");
      setSuccessMsg(
        `Imported Stripe invoice ${imported.number || imported.id} (A$${imported.total.toFixed(2)} ${imported.currency}).`
      );
      openSendPanel(imported);
    } catch {
      setError("Network error while importing Stripe invoice.");
    } finally {
      setImporting(false);
    }
  };

  const openSendPanel = (inv: StripeInvoiceSummary) => {
    setSendingFor(inv);
    setRecipientEmail(inv.customerEmail || defaultCustomerEmail || "");
    setRecipientPhone(defaultCustomerPhone || "");
    setCustomMessage(
      inv.status === "PAID"
        ? "Thank you for choosing Squeaky Kleaners! Please find your paid Stripe tax invoice attached as a PDF for your records."
        : "Please find your Squeaky Kleaners invoice attached as a PDF. Let us know if you have any questions!"
    );
    setChEmail(true);
    setChWhatsapp(false);
    setChSms(false);
    setChStripe(false);
    setError(null);
    setSuccessMsg(null);
  };

  const handleSendInvoice = async () => {
    if (!sendingFor) return;
    const sendChannels: string[] = [];
    if (chEmail) sendChannels.push("EMAIL");
    if (chWhatsapp) sendChannels.push("WHATSAPP");
    if (chSms) sendChannels.push("SMS");
    if (chStripe) sendChannels.push("STRIPE");

    if (sendChannels.length === 0) {
      setError("Tick at least one channel to send this invoice.");
      return;
    }

    setSending(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/stripe/invoices/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: sendingFor.id,
          recipientEmail: recipientEmail.trim() || null,
          recipientPhone: recipientPhone.trim() || null,
          customerName:
            sendingFor.customerName || defaultCustomerName || null,
          customMessage: customMessage.trim() || null,
          jobId: jobId || sendingFor.metadata.jobId || null,
          leadId: leadId || sendingFor.metadata.leadId || null,
          sendChannels,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        sentVia?: string[];
        invoice?: StripeInvoiceSummary;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Failed to send Stripe invoice.");
        return;
      }
      if (data.invoice) {
        setInvoices((prev) =>
          prev.map((i) => (i.id === data.invoice!.id ? data.invoice! : i))
        );
      }
      setSuccessMsg(
        `Invoice ${sendingFor.number || sendingFor.id} sent via ${(data.sentVia || []).join(", ")}!`
      );
      setSendingFor(null);
    } catch {
      setError("Network error while sending Stripe invoice.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#0a6c7a]" />
            Stripe Invoices (Import &amp; Send to Clients)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {compact
              ? "Auto-matches Stripe invoices for this client or import any Stripe invoice ID (in_...) to email from sales@squeakykleaners.com.au."
              : "Live invoices imported from Stripe. Download official PDFs or email directly to clients from sales@squeakykleaners.com.au."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="open">Open</option>
              <option value="draft">Draft</option>
              <option value="void">Void</option>
            </select>
          )}
          <button
            type="button"
            onClick={() => void loadInvoices()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Sync Stripe
          </button>
        </div>
      </div>

      {/* Import by Stripe Invoice ID */}
      <form
        onSubmit={handleImportById}
        className="px-5 py-3 bg-[#f3f8f8] border-b border-slate-200 flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={importId}
            onChange={(e) => setImportId(e.target.value)}
            placeholder="Paste Stripe Invoice ID to import (e.g. in_1Abc2Def3Ghi...)"
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
          />
        </div>
        <button
          type="submit"
          disabled={importing || !importId.trim()}
          className="px-3.5 py-1.5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
        >
          {importing ? "Importing..." : "Import Invoice"}
        </button>
      </form>

      {error && (
        <div className="mx-5 mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="mx-5 mt-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Inline Send to Client Box */}
      {sendingFor && (
        <div className="mx-5 mt-3 p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                Send Stripe Invoice {sendingFor.number || sendingFor.id} (A$
                {sendingFor.total.toFixed(2)} {sendingFor.currency})
              </div>
              <div className="text-[11px] text-slate-600">
                Customer emails are sent from{" "}
                <strong>sales@squeakykleaners.com.au</strong> with the official
                Stripe view/pay link &amp; PDF.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSendingFor(null)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Client Email
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="customer@example.com"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Client Phone (for WhatsApp / SMS)
              </label>
              <input
                type="tel"
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                placeholder="04XX XXX XXX"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Written Message to Client
              </label>
              {sendingFor.invoicePdf && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" />
                  Stripe PDF Attached Automatically
                </span>
              )}
            </div>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Write a personal note to include with the attached Stripe invoice PDF..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={chEmail}
                onChange={(e) => setChEmail(e.target.checked)}
                className="rounded border-slate-300"
              />
              <Mail className="w-3.5 h-3.5 text-[#0a6c7a]" />
              Email (sales@squeakykleaners.com.au)
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={chWhatsapp}
                onChange={(e) => setChWhatsapp(e.target.checked)}
                className="rounded border-slate-300"
              />
              WhatsApp
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={chSms}
                onChange={(e) => setChSms(e.target.checked)}
                className="rounded border-slate-300"
              />
              Carrier SMS
            </label>
            {(sendingFor.status === "OPEN" ||
              sendingFor.status === "DRAFT") && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chStripe}
                  onChange={(e) => setChStripe(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Also trigger Stripe Invoice Email
              </label>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSendInvoice()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? "Sending..." : "Send Invoice to Client"}
            </button>
          </div>
        </div>
      )}

      {/* Invoices Table */}
      <div className="overflow-x-auto mt-2">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-y border-slate-200 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Invoice</th>
              <th className="px-4 py-2.5">Client</th>
              <th className="px-4 py-2.5">Total</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && invoices.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-6 text-center text-slate-400"
                >
                  Loading invoices from Stripe...
                </td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-6 text-center text-slate-400"
                >
                  No Stripe invoices found yet. New Stripe Checkout payments
                  automatically generate invoices, or paste any Stripe Invoice
                  ID (<code>in_...</code>) above to import.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-mono font-bold text-slate-900">
                      {inv.number || inv.id}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {inv.id}
                      {inv.metadata.jobId ? ` • ${inv.metadata.jobId}` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {inv.customerName || "—"}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {inv.customerEmail || "No email"}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    A${inv.total.toFixed(2)}{" "}
                    <span className="text-[10px] font-normal text-slate-500">
                      {inv.currency}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        STATUS_BADGE[inv.status] ||
                        "bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {inv.hostedInvoiceUrl && (
                        <a
                          href={inv.hostedInvoiceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          View
                        </a>
                      )}
                      {inv.invoicePdf && (
                        <a
                          href={inv.invoicePdf}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openSendPanel(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0a6c7a] hover:bg-[#085864] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        Send to Client
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
