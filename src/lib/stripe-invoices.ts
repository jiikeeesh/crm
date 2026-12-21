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

/**
 * Ensures a Stripe invoice is finalized so `invoice_pdf` and `hosted_invoice_url` are available.
 */
export async function ensureStripeInvoiceFinalized(
  invoiceId: string
): Promise<StripeInvoiceSummary> {
  const key = getStripeKey();
  const invoice = await fetchStripeInvoiceById(invoiceId);
  if (invoice.status !== "DRAFT") {
    return invoice;
  }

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
  return mapStripeInvoice((await finRes.json()) as RawStripeInvoice);
}

/**
 * Creates and finalizes a real Stripe Invoice (AUD) for a Lead quote so Stripe generates
 * the official `invoice_pdf` and `hosted_invoice_url`.
 */
export async function createStripeQuoteInvoice(params: {
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  leadId: string;
  serviceType: string;
  serviceAddress: string;
  totalAmount: number;
}): Promise<StripeInvoiceSummary> {
  const key = getStripeKey();
  const email = params.customerEmail.trim();

  // 1. Find existing Stripe customer by email or create one
  let customerId: string | null = null;
  const searchRes = await fetch(
    `https://api.stripe.com/v1/customers?email=${encodeURIComponent(email)}&limit=1`,
    { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" }
  );
  if (searchRes.ok) {
    const searchJson = (await searchRes.json()) as {
      data?: { id: string }[];
    };
    customerId = searchJson.data?.[0]?.id || null;
  }

  if (!customerId) {
    const custBody = new URLSearchParams({
      name: params.customerName.trim() || "Valued Customer",
      email,
      ...(params.customerPhone ? { phone: params.customerPhone.trim() } : {}),
      "metadata[leadId]": params.leadId,
    });
    const createCustRes = await fetch("https://api.stripe.com/v1/customers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: custBody.toString(),
    });
    if (!createCustRes.ok) {
      throw new Error(await parseStripeResponseError(createCustRes));
    }
    const custData = (await createCustRes.json()) as { id: string };
    customerId = custData.id;
  }

  // 2. Create Draft Invoice in Stripe
  const invBody = new URLSearchParams({
    customer: customerId,
    collection_method: "send_invoice",
    days_until_due: "7",
    currency: "aud",
    description: `${params.serviceType} — ${params.serviceAddress}`,
    "metadata[leadId]": params.leadId,
    "metadata[purpose]": "QUOTE",
  });
  const invRes = await fetch("https://api.stripe.com/v1/invoices", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: invBody.toString(),
  });
  if (!invRes.ok) {
    throw new Error(await parseStripeResponseError(invRes));
  }
  const draftInv = (await invRes.json()) as { id: string };

  // 3. Attach Line Item to that Invoice
  const itemBody = new URLSearchParams({
    customer: customerId,
    invoice: draftInv.id,
    currency: "aud",
    amount: String(Math.round(params.totalAmount * 100)),
    description: `${params.serviceType} (${params.serviceAddress})`,
  });
  const itemRes = await fetch("https://api.stripe.com/v1/invoiceitems", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: itemBody.toString(),
  });
  if (!itemRes.ok) {
    throw new Error(await parseStripeResponseError(itemRes));
  }

  // 4. Finalize so Stripe generates official PDF & hosted URL
  const finRes = await fetch(
    `https://api.stripe.com/v1/invoices/${encodeURIComponent(draftInv.id)}/finalize`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
    }
  );
  if (!finRes.ok) {
    throw new Error(await parseStripeResponseError(finRes));
  }
  return mapStripeInvoice((await finRes.json()) as RawStripeInvoice);
}

export interface StripeQuoteSummary {
  id: string;
  number: string | null;
  status: string;
  currency: string;
  amountTotal: number;
  description: string | null;
}

interface RawStripeQuote {
  id: string;
  number?: string | null;
  status?: string | null;
  currency?: string | null;
  amount_total?: number | null;
  description?: string | null;
}

function mapStripeQuote(q: RawStripeQuote): StripeQuoteSummary {
  return {
    id: q.id,
    number: q.number || null,
    status: (q.status || "open").toUpperCase(),
    currency: (q.currency || "aud").toUpperCase(),
    amountTotal: Number(((q.amount_total || 0) / 100).toFixed(2)),
    description: q.description || null,
  };
}

/**
 * Fetches an existing Stripe Quote (`qt_...`) and finalizes it if it is still a draft.
 */
export async function ensureStripeQuoteFinalized(
  quoteId: string
): Promise<StripeQuoteSummary> {
  const key = getStripeKey();
  const cleanId = quoteId.trim();
  if (!cleanId.startsWith("qt_")) {
    throw new Error("Stripe Quote ID must start with 'qt_' (e.g. qt_1Abc...).");
  }

  const getRes = await fetch(
    `https://api.stripe.com/v1/quotes/${encodeURIComponent(cleanId)}`,
    { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" }
  );
  if (!getRes.ok) {
    throw new Error(await parseStripeResponseError(getRes));
  }
  const quote = mapStripeQuote((await getRes.json()) as RawStripeQuote);
  if (quote.status !== "DRAFT") {
    return quote;
  }

  const finRes = await fetch(
    `https://api.stripe.com/v1/quotes/${encodeURIComponent(cleanId)}/finalize`,
    { method: "POST", headers: { Authorization: `Bearer ${key}` } }
  );
  if (!finRes.ok) {
    throw new Error(await parseStripeResponseError(finRes));
  }
  return mapStripeQuote((await finRes.json()) as RawStripeQuote);
}

/**
 * Creates and finalizes a real Stripe Quote (NOT an invoice) so Stripe generates an official Quote PDF.
 */
export async function createStripeQuote(params: {
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  leadId: string;
  serviceType: string;
  serviceAddress: string;
  totalAmount: number;
}): Promise<StripeQuoteSummary> {
  const key = getStripeKey();
  const email = params.customerEmail.trim();

  // 1. Find or create Stripe Customer
  let customerId: string | null = null;
  const searchRes = await fetch(
    `https://api.stripe.com/v1/customers?email=${encodeURIComponent(email)}&limit=1`,
    { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" }
  );
  if (searchRes.ok) {
    const searchJson = (await searchRes.json()) as { data?: { id: string }[] };
    customerId = searchJson.data?.[0]?.id || null;
  }

  if (!customerId) {
    const custBody = new URLSearchParams({
      name: params.customerName.trim() || "Valued Customer",
      email,
      ...(params.customerPhone ? { phone: params.customerPhone.trim() } : {}),
      "metadata[leadId]": params.leadId,
    });
    const createCustRes = await fetch("https://api.stripe.com/v1/customers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: custBody.toString(),
    });
    if (!createCustRes.ok) {
      throw new Error(await parseStripeResponseError(createCustRes));
    }
    const custData = (await createCustRes.json()) as { id: string };
    customerId = custData.id;
  }

  // 2. Create ad-hoc Product for this cleaning service quote
  const prodBody = new URLSearchParams({
    name: `${params.serviceType} (${params.leadId})`,
    description: params.serviceAddress,
  });
  const prodRes = await fetch("https://api.stripe.com/v1/products", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: prodBody.toString(),
  });
  if (!prodRes.ok) {
    throw new Error(await parseStripeResponseError(prodRes));
  }
  const prodData = (await prodRes.json()) as { id: string };

  // 3. Create Draft Quote in Stripe
  const quoteBody = new URLSearchParams({
    customer: customerId,
    description: `${params.serviceType} — ${params.serviceAddress}`,
    header: "Squeaky Kleaners Cleaning Quote",
    footer:
      "If you are happy with this quote, click the approval button in your email so our team can confirm your booking.",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "aud",
    "line_items[0][price_data][unit_amount]": String(
      Math.round(params.totalAmount * 100)
    ),
    "line_items[0][price_data][product]": prodData.id,
    "metadata[leadId]": params.leadId,
  });
  const quoteRes = await fetch("https://api.stripe.com/v1/quotes", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: quoteBody.toString(),
  });
  if (!quoteRes.ok) {
    throw new Error(await parseStripeResponseError(quoteRes));
  }
  const draftQuote = (await quoteRes.json()) as { id: string };

  // 4. Finalize Quote so Stripe generates the official Quote PDF
  const finRes = await fetch(
    `https://api.stripe.com/v1/quotes/${encodeURIComponent(draftQuote.id)}/finalize`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
    }
  );
  if (!finRes.ok) {
    throw new Error(await parseStripeResponseError(finRes));
  }
  return mapStripeQuote((await finRes.json()) as RawStripeQuote);
}

/**
 * Downloads the official Stripe Quote PDF binary from files.stripe.com.
 */
export async function downloadStripeQuotePdf(
  quoteId: string
): Promise<Uint8Array | null> {
  const key = getStripeKey();
  const res = await fetch(
    `https://files.stripe.com/v1/quotes/${encodeURIComponent(quoteId)}/pdf`,
    {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    }
  );
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) return null;
  return new Uint8Array(buf);
}
