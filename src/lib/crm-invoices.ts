import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { crmInvoices, jobs, leads, payments, sequences } from "@/db/schema";
import { generateFinalJobSummaryInvoicePdf } from "@/lib/quote-pdf";
import { buildItemizedQuoteRows, parseQuoteScopeDetails } from "@/lib/quote-scope";
import { getSydneyTodayIso } from "@/lib/format";

export interface CrmInvoiceLineItem {
  description: string;
  qty: number;
  rateExGst: number;
  note?: string;
}

export type CrmInvoiceType = "DEPOSIT" | "FINAL";
export type CrmInvoiceStatus = "DRAFT" | "ISSUED" | "PAID" | "VOID";
export type InvoiceNumberingMode = "TEST" | "LIVE";

const MODE_SEQ_KEY = "ATO_INV_MODE";

function getCurrentSydneyYear(): string {
  return getSydneyTodayIso().slice(0, 4);
}

function getSeqKey(mode: InvoiceNumberingMode, year: string): string {
  return mode === "TEST" ? `ATO_INV_TEST_${year}` : `ATO_INV_LIVE_${year}`;
}

export function formatAustralianInvoiceNumber(
  mode: InvoiceNumberingMode,
  year: string,
  seq: number
): string {
  const padded = String(Math.max(1, seq)).padStart(4, "0");
  return mode === "TEST"
    ? `TEST-INV-${year}-${padded}`
    : `SK-INV-${year}-${padded}`;
}

/**
 * Reads the current invoice numbering mode (defaults to TEST so you can
 * safely run test invoices and reset before switching to fresh LIVE numbering).
 */
export async function getInvoiceNumberingMode(
  db: Database
): Promise<InvoiceNumberingMode> {
  const row = (
    await db
      .select()
      .from(sequences)
      .where(eq(sequences.key, MODE_SEQ_KEY))
      .limit(1)
  )[0];
  // Default to TEST (1) when not yet set; 0 = LIVE
  if (!row) return "TEST";
  return row.nextValue === 0 ? "LIVE" : "TEST";
}

export async function setInvoiceNumberingMode(
  db: Database,
  mode: InvoiceNumberingMode
): Promise<void> {
  const val = mode === "LIVE" ? 0 : 1;
  await db
    .insert(sequences)
    .values({ key: MODE_SEQ_KEY, prefix: mode, padLength: 1, nextValue: val })
    .onConflictDoUpdate({
      target: sequences.key,
      set: { prefix: mode, nextValue: val },
    });
}

export async function getInvoiceNumberingState(db: Database): Promise<{
  mode: InvoiceNumberingMode;
  year: string;
  lastSeq: number;
  nextNumberPreview: string;
  testCount: number;
  liveCount: number;
}> {
  const mode = await getInvoiceNumberingMode(db);
  const year = getCurrentSydneyYear();
  const seqKey = getSeqKey(mode, year);

  const [seqRow, allRows] = await Promise.all([
    db
      .select()
      .from(sequences)
      .where(eq(sequences.key, seqKey))
      .limit(1),
    db
      .select({ isTest: crmInvoices.isTest })
      .from(crmInvoices),
  ]);

  const lastSeq = seqRow[0]?.nextValue ?? 0;
  const testCount = allRows.filter((r) => r.isTest).length;
  const liveCount = allRows.length - testCount;

  return {
    mode,
    year,
    lastSeq,
    nextNumberPreview: formatAustralianInvoiceNumber(mode, year, lastSeq + 1),
    testCount,
    liveCount,
  };
}

/**
 * Atomically allocates the next sequential Australian Tax Invoice number.
 * - TEST mode: TEST-INV-YYYY-0001, TEST-INV-YYYY-0002, ...
 * - LIVE mode: SK-INV-YYYY-0001, SK-INV-YYYY-0002, ...
 */
export async function allocateAustralianInvoiceNumber(db: Database): Promise<{
  invoiceNumber: string;
  isTest: boolean;
}> {
  const mode = await getInvoiceNumberingMode(db);
  const year = getCurrentSydneyYear();
  const seqKey = getSeqKey(mode, year);
  const prefix = mode === "TEST" ? `TEST-INV-${year}` : `SK-INV-${year}`;

  const existing = (
    await db
      .select()
      .from(sequences)
      .where(eq(sequences.key, seqKey))
      .limit(1)
  )[0];

  let nextVal = (existing?.nextValue ?? 0) + 1;

  // Guard against collisions if manually edited or reset
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = formatAustralianInvoiceNumber(mode, year, nextVal);
    const conflict = (
      await db
        .select({ id: crmInvoices.id })
        .from(crmInvoices)
        .where(eq(crmInvoices.invoiceNumber, candidate))
        .limit(1)
    )[0];
    if (!conflict) break;
    nextVal++;
  }

  await db
    .insert(sequences)
    .values({ key: seqKey, prefix, padLength: 4, nextValue: nextVal })
    .onConflictDoUpdate({
      target: sequences.key,
      set: { nextValue: nextVal },
    });

  return {
    invoiceNumber: formatAustralianInvoiceNumber(mode, year, nextVal),
    isTest: mode === "TEST",
  };
}

/**
 * Resets all test invoices and resets the sequence counter so you can start
 * with a clean fresh number (either TEST-INV-YYYY-0001 or SK-INV-YYYY-0001).
 */
export async function resetTestInvoicesAndSequence(
  db: Database,
  targetMode: InvoiceNumberingMode
): Promise<{ deletedTestCount: number; nextNumberPreview: string }> {
  const testRows = await db
    .select({ id: crmInvoices.id })
    .from(crmInvoices)
    .where(eq(crmInvoices.isTest, true));

  if (testRows.length > 0) {
    await db.delete(crmInvoices).where(eq(crmInvoices.isTest, true));
  }

  const year = getCurrentSydneyYear();
  await db
    .insert(sequences)
    .values({
      key: getSeqKey("TEST", year),
      prefix: `TEST-INV-${year}`,
      padLength: 4,
      nextValue: 0,
    })
    .onConflictDoUpdate({
      target: sequences.key,
      set: { nextValue: 0 },
    });

  if (targetMode === "LIVE") {
    // Only reset LIVE counter to 0 if there are no existing LIVE invoices
    const existingLive = await db
      .select({ id: crmInvoices.id })
      .from(crmInvoices)
      .where(eq(crmInvoices.isTest, false))
      .limit(1);
    if (existingLive.length === 0) {
      await db
        .insert(sequences)
        .values({
          key: getSeqKey("LIVE", year),
          prefix: `SK-INV-${year}`,
          padLength: 4,
          nextValue: 0,
        })
        .onConflictDoUpdate({
          target: sequences.key,
          set: { nextValue: 0 },
        });
    }
  }

  await setInvoiceNumberingMode(db, targetMode);
  const state = await getInvoiceNumberingState(db);

  return {
    deletedTestCount: testRows.length,
    nextNumberPreview: state.nextNumberPreview,
  };
}

export function parseInvoiceLineItems(raw: string | null | undefined): CrmInvoiceLineItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        description: String(item?.description || "").trim(),
        qty: Math.max(1, Number(item?.qty) || 1),
        rateExGst: Number((Number(item?.rateExGst) || 0).toFixed(2)),
        note: item?.note ? String(item.note).trim() : undefined,
      }))
      .filter((item) => item.description.length > 0);
  } catch {
    return [];
  }
}

export function computeInvoiceTotals(
  lineItems: CrmInvoiceLineItem[],
  amountPaid: number
): {
  subtotalExGst: number;
  gstAmount: number;
  totalIncGst: number;
  amountPaid: number;
  balanceDue: number;
} {
  const subtotalExGst = Number(
    lineItems
      .reduce((sum, li) => sum + Math.max(1, li.qty) * li.rateExGst, 0)
      .toFixed(2)
  );
  const gstAmount = Number((subtotalExGst * 0.1).toFixed(2));
  const totalIncGst = Number((subtotalExGst + gstAmount).toFixed(2));
  const paid = Number(Math.max(0, amountPaid || 0).toFixed(2));
  const balanceDue = Math.max(0, Number((totalIncGst - paid).toFixed(2)));
  return {
    subtotalExGst,
    gstAmount,
    totalIncGst,
    amountPaid: paid,
    balanceDue,
  };
}

/**
 * Automatically creates or updates a stored DEPOSIT Tax Invoice in `crm_invoices`.
 */
export async function upsertDepositInvoice(
  db: Database,
  params: {
    leadId?: string | null;
    jobId?: string | null;
    paymentId?: string | null;
    customerName: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    serviceAddress: string;
    serviceType: string;
    preferredDate?: string | null;
    depositAmountIncGst: number;
    paymentMethod?: string | null;
    paidAt?: string | null;
    status?: CrmInvoiceStatus;
    notes?: string | null;
    actorId?: string | null;
  }
): Promise<{ id: string; invoiceNumber: string }> {
  const now = new Date().toISOString();
  const amountInc = Number((params.depositAmountIncGst || 110).toFixed(2));
  const exGst = Number((amountInc / 1.1).toFixed(2));
  const status: CrmInvoiceStatus = params.status || "PAID";
  const paid = status === "PAID" ? amountInc : 0;

  const lineItems: CrmInvoiceLineItem[] = [
    {
      description: `Booking Deposit — ${params.serviceType || "Cleaning Service"}`,
      qty: 1,
      rateExGst: exGst,
      note: "Booking deposit (deducted from final invoice balance)",
    },
  ];
  const totals = computeInvoiceTotals(lineItems, paid);

  // Check if a DEPOSIT invoice already exists for this job or lead
  let existing = params.jobId
    ? (
        await db
          .select()
          .from(crmInvoices)
          .where(
            and(
              eq(crmInvoices.jobId, params.jobId),
              eq(crmInvoices.invoiceType, "DEPOSIT")
            )
          )
          .orderBy(desc(crmInvoices.createdAt))
          .limit(1)
      )[0]
    : undefined;

  if (!existing && params.leadId) {
    existing = (
      await db
        .select()
        .from(crmInvoices)
        .where(
          and(
            eq(crmInvoices.leadId, params.leadId),
            eq(crmInvoices.invoiceType, "DEPOSIT")
          )
        )
        .orderBy(desc(crmInvoices.createdAt))
        .limit(1)
    )[0];
  }

  if (existing) {
    await db
      .update(crmInvoices)
      .set({
        jobId: params.jobId ?? existing.jobId,
        leadId: params.leadId ?? existing.leadId,
        paymentId: params.paymentId ?? existing.paymentId,
        status,
        customerName: params.customerName || existing.customerName,
        customerEmail: params.customerEmail ?? existing.customerEmail,
        customerPhone: params.customerPhone ?? existing.customerPhone,
        serviceAddress: params.serviceAddress || existing.serviceAddress,
        serviceType: params.serviceType || existing.serviceType,
        preferredDate: params.preferredDate ?? existing.preferredDate,
        lineItemsJson: JSON.stringify(lineItems),
        ...totals,
        paymentMethod: params.paymentMethod ?? existing.paymentMethod,
        paidAt: params.paidAt ?? (status === "PAID" ? now : existing.paidAt),
        notes: params.notes ?? existing.notes,
        updatedById: params.actorId ?? existing.updatedById,
        updatedAt: now,
      })
      .where(eq(crmInvoices.id, existing.id));
    return { id: existing.id, invoiceNumber: existing.invoiceNumber };
  }

  const id = await nextRecordId(db, "CRM_INVOICE");
  const { invoiceNumber, isTest } = await allocateAustralianInvoiceNumber(db);

  await db.insert(crmInvoices).values({
    id,
    invoiceNumber,
    invoiceType: "DEPOSIT",
    status,
    isTest,
    leadId: params.leadId ?? null,
    jobId: params.jobId ?? null,
    paymentId: params.paymentId ?? null,
    customerName: params.customerName || "Valued Customer",
    customerEmail: params.customerEmail ?? null,
    customerPhone: params.customerPhone ?? null,
    serviceAddress: params.serviceAddress || "Sydney NSW",
    serviceType: params.serviceType || "Cleaning Service",
    preferredDate: params.preferredDate ?? null,
    lineItemsJson: JSON.stringify(lineItems),
    ...totals,
    paymentMethod: params.paymentMethod ?? null,
    paidAt: params.paidAt ?? (status === "PAID" ? now : null),
    dueDate: getSydneyTodayIso(),
    notes: params.notes ?? null,
    createdById: params.actorId ?? null,
    updatedById: params.actorId ?? null,
    createdAt: now,
    updatedAt: now,
  });

  return { id, invoiceNumber };
}

/**
 * Automatically creates or updates a stored FINAL Tax Invoice in `crm_invoices`.
 */
export async function upsertFinalInvoice(
  db: Database,
  params: {
    jobId: string;
    leadId?: string | null;
    paymentId?: string | null;
    customerName: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    serviceAddress: string;
    serviceType: string;
    preferredDate?: string | null;
    totalIncGst: number;
    amountPaid: number;
    lineItems?: CrmInvoiceLineItem[];
    paymentMethod?: string | null;
    paidAt?: string | null;
    status?: CrmInvoiceStatus;
    notes?: string | null;
    lastSentTo?: string | null;
    actorId?: string | null;
  }
): Promise<{ id: string; invoiceNumber: string }> {
  const now = new Date().toISOString();

  let items = (params.lineItems || []).filter((li) => li.description.trim().length > 0);
  if (items.length === 0) {
    const scope = parseQuoteScopeDetails(params.notes);
    const rows = buildItemizedQuoteRows({
      serviceTitle: params.serviceType || "Cleaning Service",
      serviceAddress: params.serviceAddress,
      totalInclGst: params.totalIncGst,
      scope,
    });
    items = rows.map((r) => {
      const q = Math.max(1, Number(r.qty) || 1);
      return {
        description: r.title,
        qty: q,
        rateExGst: Number((r.unitExGst / q).toFixed(2)),
        note: r.subtitle,
      };
    });
  }

  const totals = computeInvoiceTotals(items, params.amountPaid);
  const resolvedStatus: CrmInvoiceStatus =
    params.status || (totals.balanceDue <= 0.01 && totals.totalIncGst > 0 ? "PAID" : "ISSUED");

  const existing = (
    await db
      .select()
      .from(crmInvoices)
      .where(
        and(
          eq(crmInvoices.jobId, params.jobId),
          eq(crmInvoices.invoiceType, "FINAL")
        )
      )
      .orderBy(desc(crmInvoices.createdAt))
      .limit(1)
  )[0];

  if (existing) {
    await db
      .update(crmInvoices)
      .set({
        leadId: params.leadId ?? existing.leadId,
        paymentId: params.paymentId ?? existing.paymentId,
        status: resolvedStatus,
        customerName: params.customerName || existing.customerName,
        customerEmail: params.customerEmail ?? existing.customerEmail,
        customerPhone: params.customerPhone ?? existing.customerPhone,
        serviceAddress: params.serviceAddress || existing.serviceAddress,
        serviceType: params.serviceType || existing.serviceType,
        preferredDate: params.preferredDate ?? existing.preferredDate,
        lineItemsJson: JSON.stringify(items),
        ...totals,
        paymentMethod: params.paymentMethod ?? existing.paymentMethod,
        paidAt:
          params.paidAt ??
          (resolvedStatus === "PAID" ? existing.paidAt || now : existing.paidAt),
        notes: params.notes ?? existing.notes,
        lastSentAt: params.lastSentTo ? now : existing.lastSentAt,
        lastSentTo: params.lastSentTo ?? existing.lastSentTo,
        updatedById: params.actorId ?? existing.updatedById,
        updatedAt: now,
      })
      .where(eq(crmInvoices.id, existing.id));
    return { id: existing.id, invoiceNumber: existing.invoiceNumber };
  }

  const id = await nextRecordId(db, "CRM_INVOICE");
  const { invoiceNumber, isTest } = await allocateAustralianInvoiceNumber(db);

  await db.insert(crmInvoices).values({
    id,
    invoiceNumber,
    invoiceType: "FINAL",
    status: resolvedStatus,
    isTest,
    leadId: params.leadId ?? null,
    jobId: params.jobId,
    paymentId: params.paymentId ?? null,
    customerName: params.customerName || "Valued Customer",
    customerEmail: params.customerEmail ?? null,
    customerPhone: params.customerPhone ?? null,
    serviceAddress: params.serviceAddress || "Sydney NSW",
    serviceType: params.serviceType || "Cleaning Service",
    preferredDate: params.preferredDate ?? null,
    lineItemsJson: JSON.stringify(items),
    ...totals,
    paymentMethod: params.paymentMethod ?? null,
    paidAt: params.paidAt ?? (resolvedStatus === "PAID" ? now : null),
    dueDate: getSydneyTodayIso(),
    notes: params.notes ?? null,
    lastSentAt: params.lastSentTo ? now : null,
    lastSentTo: params.lastSentTo ?? null,
    createdById: params.actorId ?? null,
    updatedById: params.actorId ?? null,
    createdAt: now,
    updatedAt: now,
  });

  return { id, invoiceNumber };
}

/**
 * Generates an official Australian Tax Invoice PDF for any stored `crm_invoices` row.
 */
export async function renderCrmInvoicePdf(
  db: Database,
  invoice: typeof crmInvoices.$inferSelect
): Promise<Uint8Array> {
  const items = parseInvoiceLineItems(invoice.lineItemsJson);

  // Pull real payment history if linked to a job (for Final invoices), otherwise build from invoice.amountPaid
  let paymentLines: { kind: string; method: string; amount: number; paidAt: string }[] = [];

  if (invoice.invoiceType === "FINAL" && invoice.jobId) {
    const jobPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.jobId, invoice.jobId));
    const recordedSum = jobPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
    if (jobPayments.length > 0 && Math.abs(recordedSum - invoice.amountPaid) < 0.05) {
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

  // Pull lead notes if available so service scope metadata stays rich
  let leadNotes: string | null = invoice.notes || null;
  if (!leadNotes && invoice.leadId) {
    const leadRow = (
      await db
        .select({ notes: leads.notes })
        .from(leads)
        .where(eq(leads.id, invoice.leadId))
        .limit(1)
    )[0];
    if (leadRow?.notes) leadNotes = leadRow.notes;
  } else if (!leadNotes && invoice.jobId) {
    const jobRow = (
      await db
        .select({ notes: jobs.notes })
        .from(jobs)
        .where(eq(jobs.id, invoice.jobId))
        .limit(1)
    )[0];
    if (jobRow?.notes) leadNotes = jobRow.notes;
  }

  return generateFinalJobSummaryInvoicePdf({
    invoiceNumber: invoice.invoiceNumber,
    jobId: invoice.jobId || invoice.leadId || invoice.invoiceNumber,
    leadId: invoice.leadId,
    customerName: invoice.customerName,
    customerEmail: invoice.customerEmail,
    customerPhone: invoice.customerPhone,
    serviceType: invoice.serviceType,
    serviceAddress: invoice.serviceAddress,
    scheduledDate: invoice.preferredDate,
    notes: leadNotes,
    jobTotal: invoice.totalIncGst,
    payments: paymentLines,
    issuedAt: invoice.createdAt,
    customLineItems: items.map((li) => ({
      description: li.description,
      subtitle: li.note,
      qty: li.qty,
      rateExGst: li.rateExGst,
    })),
    docTitle:
      invoice.invoiceType === "DEPOSIT"
        ? "Deposit Tax Invoice"
        : "Tax Invoice",
  });
}
