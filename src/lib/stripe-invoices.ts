export interface StripeInvoiceSummary {
  id: string;
  number: string | null;
  status: string;
  currency: string;
  amountDue: number;
  amountPaid: number;
  total: number;
  customerName: string | null;
  customerEmail: string | null;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
  description: string | null;
  createdAt: string;
  dueDate: string | null;
  metadata: {
    jobId?: string;
    leadId?: string;
    paymentLinkId?: string;
    purpose?: string;
  };
}

interface RawStripeInvoice {
  id: string;
  number?: string | null;
  status?: string | null;
  currency?: string | null;
  amount_due?: number | null;
  amount_paid?: number | null;
  total?: number | null;
  customer_name?: string | null;
  customer_email?: string | null;
  hosted_invoice_url?: string | null;
  invoice_pdf?: string | null;
  description?: string | null;
  created?: number | null;
  due_date?: number | null;
  metadata?: Record<string, string> | null;
}

function mapStripeInvoice(inv: RawStripeInvoice): StripeInvoiceSummary {
  return {
    id: inv.id,
    number: inv.number || null,
    status: (inv.status || "open").toUpperCase(),
    currency: (inv.currency || "aud").toUpperCase(),
    amountDue: Number(((inv.amount_due || 0) / 100).toFixed(2)),
    amountPaid: Number(((inv.amount_paid || 0) / 100).toFixed(2)),
    total: Number(((inv.total || 0) / 100).toFixed(2)),
    customerName: inv.customer_name || null,
    customerEmail: inv.customer_email || null,
    hostedInvoiceUrl: inv.hosted_invoice_url || null,
    invoicePdf: inv.invoice_pdf || null,
    description: inv.description || null,
    createdAt: inv.created
      ? new Date(inv.created * 1000).toISOString()
      : new Date().toISOString(),
    dueDate: inv.due_date ? new Date(inv.due_date * 1000).toISOString() : null,
    metadata: {
      jobId: inv.metadata?.jobId || undefined,
      leadId: inv.metadata?.leadId || undefined,
      paymentLinkId: inv.metadata?.paymentLinkId || undefined,
      purpose: inv.metadata?.purpose || undefined,
    },
  };
}

function getStripeKey(): string {
  const key = (process.env.STRIPE_SECRET_KEY || "").trim();
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }
  return key;
}

async function parseStripeResponseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error?: { message?: string; code?: string; param?: string };
    };
    if (body?.error?.message) {
      return body.error.message;
    }
  } catch {
    // ignore
  }
  return `Stripe API returned HTTP ${res.status}`;
}

/**
 * Lists recent invoices from Stripe (optionally filtered by status, customer email, or jobId).
 */
export async function listStripeInvoices(params?: {
  limit?: number;
  status?: string;
  customerEmail?: string;
  jobId?: string;
}): Promise<StripeInvoiceSummary[]> {
  const key = getStripeKey();
  const limit = Math.min(Math.max(params?.limit ?? 25, 1), 100);
  const query = new URLSearchParams({ limit: String(limit) });
  if (
    params?.status &&
    ["draft", "open", "paid", "uncollectible", "void"].includes(
      params.status.toLowerCase()
    )
  ) {
    query.set("status", params.status.toLowerCase());
  }

  const res = await fetch(
    `https://api.stripe.com/v1/invoices?${query.toString()}`,
    {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(await parseStripeResponseError(res));
  }

  const json = (await res.json()) as { data?: RawStripeInvoice[] };
  let items = (json.data || []).map(mapStripeInvoice);

  const emailFilter = (params?.customerEmail || "").trim().toLowerCase();
  const jobFilter = (params?.jobId || "").trim();

  if (emailFilter || jobFilter) {
    items = items.filter((inv) => {
      const emailMatch =
        emailFilter &&
        (inv.customerEmail || "").trim().toLowerCase() === emailFilter;
      const jobMatch = jobFilter && inv.metadata.jobId === jobFilter;
      return Boolean(emailMatch || jobMatch);
    });
  }

  return items;
}

/**
 * Imports a single Stripe invoice by its ID (`in_...`).
 */
export async function fetchStripeInvoiceById(
  invoiceId: string
): Promise<StripeInvoiceSummary> {
  const key = getStripeKey();
  const cleanId = invoiceId.trim();
  if (!cleanId.startsWith("in_")) {
    throw new Error("Stripe Invoice ID must start with 'in_' (e.g. in_1Abc...).");
  }

  const res = await fetch(
    `https://api.stripe.com/v1/invoices/${encodeURIComponent(cleanId)}`,
    {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(await parseStripeResponseError(res));
  }
  const raw = (await res.json()) as RawStripeInvoice;
  return mapStripeInvoice(raw);
}

/**
 * Triggers Stripe's native invoice email send (`POST /v1/invoices/{id}/send`).
 * Only applicable to finalized/open invoices (auto-finalizes draft invoices first).
 */
export async function sendStripeInvoiceViaStripe(
  invoiceId: string
): Promise<StripeInvoiceSummary> {
  const key = getStripeKey();
  let invoice = await fetchStripeInvoiceById(invoiceId);

  if (invoice.status === "DRAFT") {
    const finRes = await fetch(
      `https://api.stripe.com/v1/invoices/${encodeURIComponent(invoice.id)}/finalize`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
      }
    );
    if (!finRes.ok) {
      throw new Error(await parseStripeResponseError(finRes));
    }
    invoice = mapStripeInvoice((await finRes.json()) as RawStripeInvoice);
  }

  const sendRes = await fetch(
    `https://api.stripe.com/v1/invoices/${encodeURIComponent(invoice.id)}/send`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
    }
  );
  if (!sendRes.ok) {
    throw new Error(await parseStripeResponseError(sendRes));
  }
  return mapStripeInvoice((await sendRes.json()) as RawStripeInvoice);
}
