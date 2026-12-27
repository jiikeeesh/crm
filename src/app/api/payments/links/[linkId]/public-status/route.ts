import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { syncStripePaymentLinkStatus } from "@/lib/stripe-checkout";

/**
 * Lightweight public payment verification endpoint used by the customer-facing
 * `/payment/result` page right after Square redirects back.
 * Returns only non-PII status fields (`status`, `amount`, `purpose`) and triggers
 * immediate Square verification + lead auto-booking.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ linkId: string }> }
) {
  const { linkId } = await context.params;
  if (!linkId || !linkId.startsWith("PLK-")) {
    return NextResponse.json({ error: "Invalid linkId" }, { status: 400 });
  }

  const db = await getDb();
  const result = await syncStripePaymentLinkStatus(db, linkId, null);
  if (!result) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    amount: result.amount,
    purpose: result.purpose,
  });
}
