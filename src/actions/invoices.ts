"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { crmInvoices, jobs, leads, payments } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import { buildFinalJobInvoiceEmail } from "@/lib/titan-smtp";
import {
  computeInvoiceTotals,
  parseInvoiceLineItems,
  renderCrmInvoicePdf,
  resetTestInvoicesAndSequence,
  setInvoiceNumberingMode,
  upsertDepositInvoice,
  upsertFinalInvoice,
  type CrmInvoiceLineItem,
  type CrmInvoiceStatus,
  type InvoiceNumberingMode,
} from "@/lib/crm-invoices";

async function requireInvoiceEditor() {
  const actor = await requireUser();
  const isAdminOrDev =
    actor.groups.includes("DEVELOPER") ||
    actor.groups.includes("OWNER") ||
    actor.groups.includes("MANAGER");
  if (!isAdminOrDev) {
    throw new Error(
      "Only Admin and Developer roles can edit, email, or reset invoices. Sales users have view & download access only."
    );
  }
  return actor;
}

export async function updateCrmInvoiceAction(payload: {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceAddress: string;
  serviceType: string;
  preferredDate: string;
  status: CrmInvoiceStatus;
  amountPaid: number;
  paymentMethod: string;
  dueDate: string;
  notes: string;
  lineItems: CrmInvoiceLineItem[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const actor = await requireInvoiceEditor();
    const db = await getDb();

    const existing = (
      await db
        .select()
        .from(crmInvoices)
        .where(eq(crmInvoices.id, payload.id))
        .limit(1)
    )[0];
    if (!existing) {
      return { ok: false, error: "Invoice not found." };
    }

    const cleanedItems = (payload.lineItems || [])
      .map((li) => ({
        description: String(li.description || "").trim(),
        qty: Math.max(1, Number(li.qty) || 1),
        rateExGst: Number((Number(li.rateExGst) || 0).toFixed(2)),
        note: li.note ? String(li.note).trim() : undefined,
      }))
      .filter((li) => li.description.length > 0);

    if (cleanedItems.length === 0) {
      return { ok: false, error: "At least one line item is required." };
    }

    const totals = computeInvoiceTotals(cleanedItems, Number(payload.amountPaid) || 0);
    const now = new Date().toISOString();
    const nextStatus: CrmInvoiceStatus =
      payload.status === "DRAFT" ||
      payload.status === "ISSUED" ||
      payload.status === "PAID" ||
      payload.status === "VOID"
        ? payload.status
        : existing.status as CrmInvoiceStatus;

    await db
      .update(crmInvoices)
      .set({
        customerName: payload.customerName.trim() || existing.customerName,
        customerEmail: payload.customerEmail.trim() || null,
        customerPhone: payload.customerPhone.trim() || null,
        serviceAddress: payload.serviceAddress.trim() || existing.serviceAddress,
        serviceType: payload.serviceType.trim() || existing.serviceType,
        preferredDate: payload.preferredDate.trim() || null,
        status: nextStatus,
        lineItemsJson: JSON.stringify(cleanedItems),
        ...totals,
        paymentMethod: payload.paymentMethod.trim() || null,
        paidAt:
          nextStatus === "PAID"
            ? existing.paidAt || now
            : existing.paidAt,
        dueDate: payload.dueDate.trim() || existing.dueDate,
        notes: payload.notes.trim() || null,
        updatedById: actor.id,
        updatedAt: now,
      })
      .where(eq(crmInvoices.id, existing.id));

    await logAudit(db, {
      actorId: actor.id,
      action: "CRM_INVOICE_UPDATED",
      entityType: "PAYMENT",
      entityId: existing.id,
      details: {
        invoiceNumber: existing.invoiceNumber,
        status: nextStatus,
        totalIncGst: totals.totalIncGst,
        amountPaid: totals.amountPaid,
        balanceDue: totals.balanceDue,
      },
    });

    revalidatePath("/invoices");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update invoice.",
    };
  }
}

export async function sendCrmInvoiceEmailAction(payload: {
  id: string;
  overrideEmail?: string;
}): Promise<{ ok: boolean; sentTo?: string; error?: string }> {
  try {
    const actor = await requireInvoiceEditor();
    const db = await getDb();

    const invoice = (
      await db
        .select()
        .from(crmInvoices)
        .where(eq(crmInvoices.id, payload.id))
        .limit(1)
    )[0];
    if (!invoice) {
      return { ok: false, error: "Invoice not found." };
    }

    const targetEmail = (payload.overrideEmail || invoice.customerEmail || "").trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      return {
        ok: false,
        error: "Client does not have a valid email address. Edit the invoice to add an email first.",
      };
    }

    const pdfBytes = await renderCrmInvoicePdf(db, invoice);
    const items = parseInvoiceLineItems(invoice.lineItemsJson);
    const now = new Date().toISOString();

    let paymentLines: { kind: string; method: string; amount: number; paidAt: string }[] = [];
    if (invoice.invoiceType === "FINAL" && invoice.jobId) {
      const jobPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.jobId, invoice.jobId));
      const sum = jobPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      if (jobPayments.length > 0 && Math.abs(sum - invoice.amountPaid) < 0.05) {
        paymentLines = jobPayments.map((p) => ({
          kind: p.kind,
          method: p.method,
          amount: Number(p.amount || 0),
          paidAt: p.recordedAt,
        }));
      }
    }
    if (paymentLines.length === 0 && invoice.amountPaid > 0) {
      paymentLines = [
        {
          kind: invoice.invoiceType === "DEPOSIT" ? "DEPOSIT" : "BALANCE",
          method: invoice.paymentMethod || "SQUARE",
          amount: invoice.amountPaid,
          paidAt: invoice.paidAt || invoice.updatedAt || invoice.createdAt,
        },
      ];
    }

    const emailContent = buildFinalJobInvoiceEmail({
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      jobId: invoice.jobId || invoice.leadId || invoice.invoiceNumber,
      serviceType: invoice.serviceType,
      serviceAddress: invoice.serviceAddress,
      notes: invoice.notes,
      jobTotal: invoice.totalIncGst,
      payments: paymentLines,
      customLineItems: items.map((li) => ({
        description: li.description,
        qty: li.qty,
        rateExGst: li.rateExGst,
      })),
    });

    const safeName = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "");
    await sendNotification(db, {
      channel: "EMAIL",
      recipientContact: targetEmail,
      eventType: "CRM_INVOICE_EMAILED",
      title: emailContent.subject,
      message: emailContent.text,
      html: emailContent.html,
      entityType: invoice.jobId ? "JOB" : invoice.leadId ? "LEAD" : "PAYMENT",
      entityId: invoice.jobId || invoice.leadId || invoice.id,
      senderProfile: "SALES",
      attachments: [
        {
          filename: `Squeaky-Kleaners-Tax-Invoice-${safeName}.pdf`,
          contentType: "application/pdf",
          base64: Buffer.from(pdfBytes).toString("base64"),
        },
      ],
    });

    await db
      .update(crmInvoices)
      .set({
        lastSentAt: now,
        lastSentTo: targetEmail,
        updatedById: actor.id,
        updatedAt: now,
      })
      .where(eq(crmInvoices.id, invoice.id));

    await logAudit(db, {
      actorId: actor.id,
      action: "CRM_INVOICE_EMAILED",
      entityType: "PAYMENT",
      entityId: invoice.id,
      details: {
        invoiceNumber: invoice.invoiceNumber,
        sentTo: targetEmail,
      },
    });

    revalidatePath("/invoices");
    return { ok: true, sentTo: targetEmail };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to email invoice.",
    };
  }
}

export async function createCrmInvoiceFromJobAction(payload: {
  jobId: string;
  invoiceType: "DEPOSIT" | "FINAL";
}): Promise<{ ok: boolean; invoiceNumber?: string; error?: string }> {
  try {
    const actor = await requireInvoiceEditor();
    const db = await getDb();

    const job = (
      await db.select().from(jobs).where(eq(jobs.id, payload.jobId)).limit(1)
    )[0];
    if (!job) {
      return { ok: false, error: "Job not found." };
    }

    const lead = job.leadId
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, job.leadId))
            .limit(1)
        )[0]
      : undefined;

    const jobPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.jobId, job.id));

    if (payload.invoiceType === "DEPOSIT") {
      const depPay = jobPayments.find((p) => p.kind === "DEPOSIT");
      const depAmount = depPay?.amount || lead?.depositAmount || 110;
      const res = await upsertDepositInvoice(db, {
        leadId: job.leadId,
        jobId: job.id,
        paymentId: depPay?.id ?? null,
        customerName: lead?.customerName || "Valued Customer",
        customerEmail: lead?.email ?? null,
        customerPhone: lead?.phone ?? null,
        serviceAddress: job.serviceAddress,
        serviceType: job.serviceType,
        preferredDate: job.scheduledDate,
        depositAmountIncGst: depAmount,
        paymentMethod: depPay?.method || "SQUARE",
        paidAt: depPay?.recordedAt || lead?.depositVerifiedAt || null,
        status: depPay || lead?.depositStatus === "VERIFIED" ? "PAID" : "ISSUED",
        notes: lead?.notes || job.notes || null,
        actorId: actor.id,
      });
      revalidatePath("/invoices");
      return { ok: true, invoiceNumber: res.invoiceNumber };
    } else {
      const totalPaid = Number(
        jobPayments.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
      );
      const lastPay = jobPayments[jobPayments.length - 1];
      const res = await upsertFinalInvoice(db, {
        jobId: job.id,
        leadId: job.leadId,
        paymentId: lastPay?.id ?? null,
        customerName: lead?.customerName || "Valued Customer",
        customerEmail: lead?.email ?? null,
        customerPhone: lead?.phone ?? null,
        serviceAddress: job.serviceAddress,
        serviceType: job.serviceType,
        preferredDate: job.scheduledDate,
        totalIncGst: job.totalAmount,
        amountPaid: totalPaid,
        paymentMethod: lastPay?.method || null,
        paidAt: totalPaid >= job.totalAmount && job.totalAmount > 0 ? lastPay?.recordedAt || new Date().toISOString() : null,
        notes: lead?.notes || job.notes || null,
        actorId: actor.id,
      });
      revalidatePath("/invoices");
      return { ok: true, invoiceNumber: res.invoiceNumber };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to generate invoice.",
    };
  }
}

export async function resetTestInvoicesAction(payload: {
  targetMode: InvoiceNumberingMode;
}): Promise<{ ok: boolean; deletedTestCount?: number; nextNumberPreview?: string; error?: string }> {
  try {
    const actor = await requireInvoiceEditor();
    const db = await getDb();
    const res = await resetTestInvoicesAndSequence(db, payload.targetMode);

    await logAudit(db, {
      actorId: actor.id,
      action: "CRM_INVOICES_TEST_RESET",
      entityType: "PAYMENT",
      entityId: "ATO_INVOICE_SEQUENCE",
      details: {
        deletedTestCount: res.deletedTestCount,
        targetMode: payload.targetMode,
        nextNumberPreview: res.nextNumberPreview,
      },
    });

    revalidatePath("/invoices");
    return { ok: true, ...res };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to reset test invoices.",
    };
  }
}

export async function setInvoiceNumberingModeAction(payload: {
  mode: InvoiceNumberingMode;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const actor = await requireInvoiceEditor();
    const db = await getDb();
    await setInvoiceNumberingMode(db, payload.mode);

    await logAudit(db, {
      actorId: actor.id,
      action: "CRM_INVOICE_MODE_CHANGED",
      entityType: "PAYMENT",
      entityId: "ATO_INVOICE_SEQUENCE",
      details: { mode: payload.mode },
    });

    revalidatePath("/invoices");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to switch invoice mode.",
    };
  }
}
