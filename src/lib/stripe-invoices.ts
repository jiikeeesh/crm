import { getSquareConfig, squareHeaders } from "@/lib/stripe-checkout";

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
  version?: number;
  metadata: {
    jobId?: string;
    leadId?: string;
    paymentLinkId?: string;
    purpose?: string;
  };
}

interface RawSquareInvoice {
  id: string;
  version?: number;
  invoice_number?: string | null;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  public_url?: string | null;
  created_at?: string | null;
  primary_recipient?: {
    given_name?: string | null;
    family_name?: string | null;
    company_name?: string | null;
    email_address?: string | null;
  } | null;
  payment_requests?: {
    due_date?: string | null;
    computed_amount_money?: { amount?: number | null; currency?: string | null };
    total_completed_amount_money?: { amount?: number | null; currency?: string | null };
  }[];
  custom_fields?: { label?: string; value?: string }[];
}

function mapSquareStatus(status?: string | null): string {
  const s = (status || "UNPAID").toUpperCase();
  if (s === "UNPAID" || s === "SCHEDULED" || s === "PARTIALLY_PAID") return "OPEN";
  if (s === "PAID") return "PAID";
  if (s === "DRAFT") return "DRAFT";
  if (s === "CANCELED" || s === "REFUNDED") return "VOID";
  return s;
}

function mapSquareInvoice(inv: RawSquareInvoice): StripeInvoiceSummary {
  const req = inv.payment_requests?.[0];
  const totalCents = req?.computed_amount_money?.amount || 0;
  const paidCents = req?.total_completed_amount_money?.amount || 0;
  const dueCents = Math.max(0, totalCents - paidCents);
  const currency = (req?.computed_amount_money?.currency || "AUD").toUpperCase();

  const recipient = inv.primary_recipient;
  const fullName = [recipient?.given_name, recipient?.family_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  const customerName = fullName || recipient?.company_name || null;

  const customMap = Object.fromEntries(
    (inv.custom_fields || [])
      .filter((f) => f.label && f.value)
      .map((f) => [String(f.label).toLowerCase(), String(f.value)])
  );

  return {
    id: inv.id,
    number: inv.invoice_number || null,
    status: mapSquareStatus(inv.status),
    currency,
    amountDue: Number((dueCents / 100).toFixed(2)),
    amountPaid: Number((paidCents / 100).toFixed(2)),
    total: Number((totalCents / 100).toFixed(2)),
    customerName,
    customerEmail: recipient?.email_address || null,
    hostedInvoiceUrl: inv.public_url || null,
    invoicePdf: null,
    description: inv.title || inv.description || null,
    createdAt: inv.created_at || new Date().toISOString(),
    dueDate: req?.due_date || null,
    version: inv.version ?? 0,
    metadata: {
      jobId: customMap.jobid || customMap["job id"] || undefined,
      leadId: customMap.leadid || customMap["lead id"] || undefined,
      paymentLinkId: customMap.paymentlinkid || undefined,
      purpose: customMap.purpose || undefined,
    },
  };
}

function requireSquareInvoicesConfig() {
  const sq = getSquareConfig();
  if (!sq.accessToken) {
    throw new Error("SQUARE_ACCESS_TOKEN is not configured.");
  }
  if (!sq.locationId) {
    throw new Error("SQUARE_LOCATION_ID is not configured.");
  }
  return sq;
}

async function parseSquareResponseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      errors?: { detail?: string; code?: string; field?: string }[];
    };
    const first = body?.errors?.[0];
    if (first?.detail || first?.code) {
      return first.detail || first.code || `Square API returned HTTP ${res.status}`;
    }
  } catch {
    // ignore
  }
  return `Square API returned HTTP ${res.status}`;
}

/**
 * Lists recent invoices from Square for the active location
 * (optionally filtered by status, customer email, or jobId).
 */
export async function listStripeInvoices(params?: {
  limit?: number;
  status?: string;
  customerEmail?: string;
  jobId?: string;
}): Promise<StripeInvoiceSummary[]> {
  const sq = requireSquareInvoicesConfig();
  const limit = Math.min(Math.max(params?.limit ?? 25, 1), 100);
  const query = new URLSearchParams({
    location_id: sq.locationId,
    limit: String(limit),
  });

  const res = await fetch(`${sq.baseUrl}/v2/invoices?${query.toString()}`, {
    headers: squareHeaders(sq.accessToken),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseSquareResponseError(res));
  }

  const json = (await res.json()) as { invoices?: RawSquareInvoice[] };
  let items = (json.invoices || []).map(mapSquareInvoice);

  if (params?.status) {
    const wanted = params.status.trim().toUpperCase();
    items = items.filter((inv) => inv.status === wanted);
  }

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
 * Imports a single Square invoice by its ID (e.g. `inv:0-...`).
 */
export async function fetchStripeInvoiceById(
  invoiceId: string
): Promise<StripeInvoiceSummary> {
  const sq = requireSquareInvoicesConfig();
  const cleanId = invoiceId.trim();
  if (!cleanId) {
    throw new Error("Square Invoice ID is required (e.g. inv:0-...).");
  }

  const res = await fetch(
    `${sq.baseUrl}/v2/invoices/${encodeURIComponent(cleanId)}`,
    {
      headers: squareHeaders(sq.accessToken),
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(await parseSquareResponseError(res));
  }
  const json = (await res.json()) as { invoice?: RawSquareInvoice };
  if (!json.invoice) {
    throw new Error("Square returned an empty invoice payload.");
  }
  return mapSquareInvoice(json.invoice);
}

/**
 * Publishes a DRAFT Square invoice via Square's Invoices API so Square sends/activates its public link.
 * Already-published invoices are returned as-is.
 */
export async function sendStripeInvoiceViaStripe(
  invoiceId: string
): Promise<StripeInvoiceSummary> {
  const sq = requireSquareInvoicesConfig();
  const invoice = await fetchStripeInvoiceById(invoiceId);

  if (invoice.status !== "DRAFT") {
    return invoice;
  }

  const pubRes = await fetch(
    `${sq.baseUrl}/v2/invoices/${encodeURIComponent(invoice.id)}/publish`,
    {
      method: "POST",
      headers: squareHeaders(sq.accessToken),
      body: JSON.stringify({
        version: invoice.version ?? 0,
        idempotency_key: `pub-${invoice.id}-${Date.now()}`,
      }),
    }
  );
  if (!pubRes.ok) {
    throw new Error(await parseSquareResponseError(pubRes));
  }
  const json = (await pubRes.json()) as { invoice?: RawSquareInvoice };
  return json.invoice ? mapSquareInvoice(json.invoice) : invoice;
}
