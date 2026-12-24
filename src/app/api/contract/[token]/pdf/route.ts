import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contracts } from "@/db/schema";
import { buildContractPdf } from "@/lib/contract-pdf";
import type { ContractFormValues } from "@/lib/contract-template";

/**
 * Public token-authenticated PDF download for the contractor after signing.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid link." }, { status: 404 });
  }

  const db = await getDb();
  const row = (
    await db.select().from(contracts).where(eq(contracts.token, token)).limit(1)
  )[0];

  if (!row) {
    return NextResponse.json(
      { error: "Contract link expired or not found." },
      { status: 404 }
    );
  }
  if (row.status === "IMPORTED") {
    return NextResponse.json(
      { error: "This contract link has expired." },
      { status: 410 }
    );
  }
  if (row.status !== "SIGNED" || !row.formData || !row.signedAt) {
    return NextResponse.json(
      { error: "Contract has not been signed yet." },
      { status: 409 }
    );
  }

  const pdfBytes = await buildContractPdf({
    id: row.id,
    templateType: row.templateType,
    roleTitle: row.roleTitle,
    payType: row.payType,
    payRate: row.payRate,
    createdAt: row.createdAt,
    form: JSON.parse(row.formData) as ContractFormValues,
    signatureType: row.signatureType || "TYPED",
    signatureData: row.signatureData || row.recipientName,
    signedAt: row.signedAt,
    signerIp: row.signerIp || "unknown",
    signerUserAgent: row.signerUserAgent || "unknown",
  });

  const fileName = `SqueakyKleaners-Signed-Contract-${row.id}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
