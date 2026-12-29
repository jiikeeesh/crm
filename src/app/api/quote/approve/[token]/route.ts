import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { approveQuoteAndGetCheckoutLink } from "@/lib/quote-approval";

export async function POST(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token?.trim()) {
    return NextResponse.json({ error: "Invalid link." }, { status: 400 });
  }

  const db = await getDb();
  const result = await approveQuoteAndGetCheckoutLink(db, token);

  if (!result.found) {
    return NextResponse.json(
      { error: "Quote approval link not found or expired." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    alreadyApproved: result.alreadyApproved,
    approvedAt: result.approvedAt,
    leadId: result.leadId,
    depositLink: result.depositLink,
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const db = await getDb();
  const result = await approveQuoteAndGetCheckoutLink(db, token || "");

  if (result.found && !result.alreadyPaid && result.depositLink?.url) {
    return NextResponse.redirect(result.depositLink.url, 302);
  }

  return NextResponse.json(
    {
      ok: result.found,
      alreadyPaid: result.alreadyPaid,
      leadId: result.leadId || null,
    },
    { status: result.found ? 200 : 404 }
  );
}
