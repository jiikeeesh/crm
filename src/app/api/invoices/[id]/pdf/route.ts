import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { crmInvoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { renderCrmInvoicePdf } from "@/lib/crm-invoices";

/**
 * Downloads (or previews with ?preview=1) an official Australian Tax Invoice PDF
 * from the Billing & Legal -> Invoices registry.
 * Accessible to Sales (view + download only), Admin (Owner/Manager), and Developer.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canAccess =
    hasPermission(user, "invoices:manage") ||
    hasPermission(user, "finance:view") ||
    user.groups.includes("SALES_REP") ||
    user.groups.includes("OWNER") ||
    user.groups.includes("MANAGER") ||
    user.groups.includes("DEVELOPER");

  if (!canAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const invoice = (
    await db
      .select()
      .from(crmInvoices)
      .where(eq(crmInvoices.id, id))
      .limit(1)
  )[0];

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const pdfBytes = await renderCrmInvoicePdf(db, invoice);
  const url = new URL(request.url);
  const isPreview = url.searchParams.get("preview") === "1";
  const safeName = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "");

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${isPreview ? "inline" : "attachment"}; filename="Squeaky-Kleaners-Tax-Invoice-${safeName}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
