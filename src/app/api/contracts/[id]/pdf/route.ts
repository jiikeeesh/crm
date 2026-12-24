import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contracts } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getContractTemplatePermission, hasPermission } from "@/lib/rbac";
import { buildContractPdf } from "@/lib/contract-pdf";
import type { ContractFormValues } from "@/lib/contract-template";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "contracts:manage")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();

  const row = (
    await db.select().from(contracts).where(eq(contracts.id, id)).limit(1)
  )[0];

  if (!row) {
    return NextResponse.json({ error: "Contract not found." }, { status: 404 });
  }
  if (!hasPermission(user, getContractTemplatePermission(row.templateType))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (
    (row.status !== "SIGNED" && row.status !== "IMPORTED") ||
    !row.formData ||
    !row.signedAt
  ) {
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

  const safeName = row.recipientName
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const fileName = `SqueakyKleaners-Contract-${row.id}${safeName ? `-${safeName}` : ""}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
