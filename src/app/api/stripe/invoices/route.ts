import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  fetchStripeInvoiceById,
  listStripeInvoices,
} from "@/lib/stripe-invoices";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (
    !hasPermission(user, "invoices:manage") &&
    !hasPermission(user, "finance:view")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const invoiceId = (url.searchParams.get("invoiceId") || "").trim();
  const customerEmail = (url.searchParams.get("email") || "").trim();
  const jobId = (url.searchParams.get("jobId") || "").trim();
  const status = (url.searchParams.get("status") || "").trim();
  const limitParam = Number(url.searchParams.get("limit") || 25);

  try {
    if (invoiceId) {
      const invoice = await fetchStripeInvoiceById(invoiceId);
      return NextResponse.json({ ok: true, invoices: [invoice] });
    }

    const invoices = await listStripeInvoices({
      limit: Number.isFinite(limitParam) ? limitParam : 25,
      status: status || undefined,
      customerEmail: customerEmail || undefined,
      jobId: jobId || undefined,
    });
    return NextResponse.json({ ok: true, invoices });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not load invoices from Square.",
      },
      { status: 400 }
    );
  }
}
