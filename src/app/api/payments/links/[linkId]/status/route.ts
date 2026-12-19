import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { syncStripePaymentLinkStatus } from "@/lib/stripe-checkout";

/**
 * Live Stripe payment status check for a payment link.
 * Automatically verifies Stripe Checkout payment, records locked payment in D1,
 * auto-books leads on deposit verification, and marks expired links after 30 min.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ linkId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { linkId } = await context.params;
  if (!linkId) {
    return NextResponse.json({ error: "Missing linkId" }, { status: 400 });
  }

  const autoClose =
    new URL(request.url).searchParams.get("autoClose") === "1";

  const db = await getDb();
  const result = await syncStripePaymentLinkStatus(db, linkId, user.id, {
    autoCloseJob: autoClose,
  });
  if (!result) {
    return NextResponse.json(
      { error: "Payment link not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, link: result });
}
