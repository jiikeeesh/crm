import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const SUPPLIER = {
  legalName: "SQUEAKY KLEANERS PTY LTD",
  displayName: "Squeaky Kleaners Pty Ltd",
  abn: "ABN 69 671 705 552",
  gstStatus: "GST Registered",
  address: "200A Marion St, Bankstown NSW 2200, Australia",
  shortAddress: "200A Marion St, Bankstown NSW 2200",
  phone: "02 9070 3139",
  salesEmail: "sales@squeakykleaners.com.au",
  infoEmail: "info@squeakykleaners.com.au",
  website: "squeakykleaners.com.au",
};

function sanitizePdfText(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\x20-\x7E]/g, "-")
    .trim();
}

function formatAuCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `A$${safe.toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatAuDate(iso?: string | null): string {
  if (!iso) return "To be confirmed";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return sanitizePdfText(iso).slice(0, 16);
  }
  return d.toLocaleDateString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}

function addDaysFormatted(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `${days} days from issue`;
  const target = new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
  return formatAuDate(target.toISOString());
}

function drawRightAlignedText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
  color: ReturnType<typeof rgb>
) {
  const clean = sanitizePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, {
    x: rightX - w,
    y,
    size,
    font,
    color,
  });
}

function wrapPdfText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const words = sanitizePdfText(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const CUSTOMER_TERMS_SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "1. Quotes, GST & Scope of Work (ATO & NSW Fair Trading)",
    body: "All quotes and tax invoices are issued in Australian Dollars (AUD) inclusive of 10% Goods and Services Tax (GST) under A New Tax System (Goods and Services Tax) Act 1999 (Cth). Quotes are valid for 14 days from issue and are based on the property size, condition, and service details provided. If site conditions differ materially (such as extra rooms, heavy build-up, or additional services requested on site), any variation will be quoted and agreed before extra work proceeds.",
  },
  {
    heading: "2. Booking Confirmation & Advance Deposit",
    body: "To confirm and reserve a booking slot, an advance booking deposit of A$100.00 + 10% GST (A$110.00 AUD total) is required unless otherwise approved in writing. The advance deposit is credited in full towards the final tax invoice total.",
  },
  {
    heading: "3. Balance Payment Terms & Official Tax Invoices",
    body: "The remaining balance is due immediately upon completion of the cleaning service via our secure Square payment link/QR code, card, or approved cash payment. Official ATO-compliant Tax Invoices and receipts are issued electronically.",
  },
  {
    heading: "4. Cancellations & Rescheduling",
    body: "A minimum of 24 hours' written notice is required to cancel or reschedule a confirmed booking. Cancellations or lock-outs with less than 24 hours' notice may forfeit the A$110.00 booking deposit to cover allocated cleaner scheduling and travel costs.",
  },
  {
    heading: "5. Property Access, Utilities & Parking",
    body: "The client must ensure safe, unobstructed access to the property at the scheduled time along with active running water and electricity. Where paid or restricted street parking applies, reasonable parking access or parking fees are the client's responsibility.",
  },
  {
    heading: "6. 72-Hour Satisfaction & Bond-Back Re-Clean Guarantee",
    body: "For eligible End of Lease and residential cleaning services, Squeaky Kleaners Pty Ltd provides a 72-hour rectification guarantee covering items within the agreed scope. Concerns must be reported within 72 hours of completion with photos or the property manager's checklist so we can arrange a prompt re-clean at no extra charge.",
  },
  {
    heading: "7. Australian Consumer Law (ACL) & Liability",
    body: "Our services come with guarantees that cannot be excluded under the Australian Consumer Law (Schedule 2, Competition and Consumer Act 2010 (Cth)). Nothing in these terms excludes, restricts, or modifies your statutory rights under the ACL. Subject to the ACL, Squeaky Kleaners Pty Ltd is not liable for pre-existing wear, permanent staining, unsealed surfaces, faulty fixtures, or undisclosed fragile items. Any alleged service damage must be reported in writing within 24 hours of completion.",
  },
  {
    heading: "8. Privacy Act 1988 (Cth) & Governing Law",
    body: "Personal information and before/after service photos are handled in accordance with the Privacy Act 1988 (Cth) and Australian Privacy Principles strictly for service delivery, quality assurance, and statutory record-keeping. These Terms & Conditions are governed by the laws of New South Wales, Australia.",
  },
];

function appendTermsAndConditionsPage(
  pdfDoc: PDFDocument,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  docLabel: string,
  refId: string
) {
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const margin = 44;
  const maxWidth = width - margin * 2;

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255);
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255);
  const gold = rgb(245 / 255, 184 / 255, 65 / 255);
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(100 / 255, 116 / 255, 139 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);
  const white = rgb(1, 1, 1);

  // Top gold accent strip
  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: gold });

  // Compact branded header
  page.drawRectangle({
    x: 0,
    y: height - 86,
    width,
    height: 80,
    color: deepTeal,
  });

  page.drawText(`${SUPPLIER.legalName} — TERMS & CONDITIONS`, {
    x: margin,
    y: height - 40,
    size: 13,
    font: fontBold,
    color: gold,
  });
  page.drawText(
    `${SUPPLIER.abn} (${SUPPLIER.gstStatus})  |  ${sanitizePdfText(docLabel)} Ref: ${sanitizePdfText(refId)}  |  Page 2 of 2`,
    {
      x: margin,
      y: height - 60,
      size: 8.6,
      font: fontRegular,
      color: white,
    }
  );

  let y = height - 110;
  for (const sec of CUSTOMER_TERMS_SECTIONS) {
    page.drawText(sec.heading, {
      x: margin,
      y,
      size: 9.2,
      font: fontBold,
      color: brandTeal,
    });
    y -= 13;

    const lines = wrapPdfText(sec.body, fontRegular, 8.3, maxWidth);
    for (const line of lines) {
      page.drawText(line, {
        x: margin,
        y,
        size: 8.3,
        font: fontRegular,
        color: ink,
      });
      y -= 11.4;
    }
    y -= 8;
  }

  // Footer
  page.drawLine({
    start: { x: margin, y: 62 },
    end: { x: width - margin, y: 62 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    `${SUPPLIER.displayName}  |  ${SUPPLIER.abn}  |  ${SUPPLIER.shortAddress}  |  ${SUPPLIER.infoEmail}  |  ${SUPPLIER.phone}`,
    {
      x: margin,
      y: 44,
      size: 7.8,
      font: fontRegular,
      color: muted,
    }
  );
}

/**
 * Generates an Australian Government (ATO & Australian Consumer Law) compliant
 * Quotation PDF (or unpaid Tax Invoice fallback) using pdf-lib.
 * Works natively in both Node.js and Cloudflare Workers.
 */
export async function generateLeadQuoteInvoicePdf(params: {
  leadId: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  customerAbn?: string | null;
  serviceType: string;
  serviceAddress: string;
  preferredDate?: string | null;
  totalAmount: number;
  issuedAt: string;
  approvalUrl: string;
  validDays?: number;
  documentKind?: "QUOTATION" | "TAX_INVOICE";
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255); // #07222b
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255); // #0a6c7a
  const gold = rgb(245 / 255, 184 / 255, 65 / 255); // #f5b841
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(100 / 255, 116 / 255, 139 / 255);
  const softBg = rgb(243 / 255, 248 / 255, 248 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);
  const white = rgb(1, 1, 1);

  const margin = 44;
  const contentWidth = width - margin * 2;
  const isTaxInvoice = params.documentKind === "TAX_INVOICE";
  const docTitle = isTaxInvoice ? "TAX INVOICE" : "QUOTATION";
  const validDays = params.validDays ?? 14;
  const issueDateAu = formatAuDate(params.issuedAt);
  const validUntilAu = addDaysFormatted(params.issuedAt, validDays);

  // Top gold accent strip
  page.drawRectangle({
    x: 0,
    y: height - 6,
    width,
    height: 6,
    color: gold,
  });

  // Header band (deep midnight teal) — includes mandatory Supplier Legal Name, ABN & Address
  page.drawRectangle({
    x: 0,
    y: height - 124,
    width,
    height: 118,
    color: deepTeal,
  });

  page.drawText(SUPPLIER.legalName, {
    x: margin,
    y: height - 42,
    size: 16.5,
    font: fontBold,
    color: white,
  });
  page.drawText(`${SUPPLIER.abn}  |  ${SUPPLIER.gstStatus}`, {
    x: margin,
    y: height - 60,
    size: 9.5,
    font: fontBold,
    color: gold,
  });
  page.drawText(SUPPLIER.address, {
    x: margin,
    y: height - 76,
    size: 8.8,
    font: fontRegular,
    color: rgb(186 / 255, 218 / 255, 224 / 255),
  });
  page.drawText(
    `Phone: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}  |  ${SUPPLIER.website}`,
    {
      x: margin,
      y: height - 92,
      size: 8.5,
      font: fontRegular,
      color: rgb(186 / 255, 218 / 255, 224 / 255),
    }
  );

  // Right-side Document Title & Metadata
  drawRightAlignedText(
    page,
    docTitle,
    width - margin,
    height - 44,
    18,
    fontBold,
    gold
  );
  drawRightAlignedText(
    page,
    `${isTaxInvoice ? "Invoice" : "Quote"} Ref: ${sanitizePdfText(params.leadId)}`,
    width - margin,
    height - 64,
    9.2,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    `Date of Issue: ${issueDateAu}`,
    width - margin,
    height - 80,
    8.8,
    fontRegular,
    rgb(186 / 255, 218 / 255, 224 / 255)
  );
  drawRightAlignedText(
    page,
    isTaxInvoice
      ? `Due Date: ${params.preferredDate ? formatAuDate(params.preferredDate) : "Upon Completion"}`
      : `Valid Until: ${validUntilAu} (${validDays} Days)`,
    width - margin,
    height - 95,
    8.8,
    fontRegular,
    rgb(186 / 255, 218 / 255, 224 / 255)
  );

  // Two-column Customer & Service Details Cards
  const boxTop = height - 144;
  const boxH = 104;
  const colW = (contentWidth - 14) / 2;

  // Left card: Client / Buyer
  page.drawRectangle({
    x: margin,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(isTaxInvoice ? "BUYER / BILLED TO" : "PREPARED FOR (CLIENT)", {
    x: margin + 12,
    y: boxTop - 18,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36),
    {
      x: margin + 12,
      y: boxTop - 35,
      size: 11.5,
      font: fontBold,
      color: ink,
    }
  );
  let leftY = boxTop - 51;
  if (params.customerEmail) {
    page.drawText(
      `Email: ${sanitizePdfText(params.customerEmail).slice(0, 38)}`,
      {
        x: margin + 12,
        y: leftY,
        size: 8.6,
        font: fontRegular,
        color: muted,
      }
    );
    leftY -= 14;
  }
  if (params.customerPhone) {
    page.drawText(
      `Phone: ${sanitizePdfText(params.customerPhone).slice(0, 28)}`,
      {
        x: margin + 12,
        y: leftY,
        size: 8.6,
        font: fontRegular,
        color: muted,
      }
    );
    leftY -= 14;
  }
  if (params.customerAbn) {
    page.drawText(`Client ABN: ${sanitizePdfText(params.customerAbn)}`, {
      x: margin + 12,
      y: leftY,
      size: 8.6,
      font: fontBold,
      color: ink,
    });
  } else if (params.totalAmount >= 1000) {
    page.drawText("Currency: Australian Dollars (AUD)", {
      x: margin + 12,
      y: leftY,
      size: 8.2,
      font: fontRegular,
      color: muted,
    });
  }

  // Right card: Property & Schedule
  const rightX = margin + colW + 14;
  page.drawRectangle({
    x: rightX,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText("SERVICE PROPERTY & TERMS", {
    x: rightX + 12,
    y: boxTop - 18,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });
  const addrLines = wrapPdfText(
    params.serviceAddress || "Greater Sydney, NSW",
    fontBold,
    9.2,
    colW - 24
  ).slice(0, 2);
  let rightY = boxTop - 35;
  for (const line of addrLines) {
    page.drawText(line, {
      x: rightX + 12,
      y: rightY,
      size: 9.2,
      font: fontBold,
      color: ink,
    });
    rightY -= 13;
  }
  page.drawText(
    `Preferred Date: ${formatAuDate(params.preferredDate)}`,
    {
      x: rightX + 12,
      y: Math.min(rightY - 2, boxTop - 64),
      size: 8.6,
      font: fontRegular,
      color: muted,
    }
  );
  page.drawText("Advance Deposit: A$110.00 (incl. 10% GST)", {
    x: rightX + 12,
    y: Math.min(rightY - 16, boxTop - 78),
    size: 8.6,
    font: fontRegular,
    color: muted,
  });
  page.drawText("Tax Basis: Taxable Supply (10% GST Included)", {
    x: rightX + 12,
    y: Math.min(rightY - 30, boxTop - 92),
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });

  // ATO-Compliant 5-Column Itemized Table
  const tableTop = boxTop - boxH - 24;
  page.drawRectangle({
    x: margin,
    y: tableTop - 26,
    width: contentWidth,
    height: 26,
    color: deepTeal,
  });

  const colQtyRight = width - margin - 215;
  const colUnitRight = width - margin - 140;
  const colGstRight = width - margin - 78;
  const colTotalRight = width - margin - 10;

  page.drawText("TAXABLE SUPPLY / SERVICE DESCRIPTION", {
    x: margin + 12,
    y: tableTop - 16,
    size: 8.3,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, "QTY", colQtyRight, tableTop - 16, 8.3, fontBold, white);
  drawRightAlignedText(
    page,
    "UNIT (EX. GST)",
    colUnitRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    "GST (10%)",
    colGstRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    "TOTAL (AUD)",
    colTotalRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );

  const subtotalExGst = Number((params.totalAmount / 1.1).toFixed(2));
  const gstPortion = Number((params.totalAmount - subtotalExGst).toFixed(2));

  // Item Row
  const rowH = 58;
  const rowY = tableTop - 26 - rowH;
  page.drawRectangle({
    x: margin,
    y: rowY,
    width: contentWidth,
    height: rowH,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(
    sanitizePdfText(params.serviceType || "Cleaning Service").slice(0, 44),
    {
      x: margin + 12,
      y: rowY + 36,
      size: 10.5,
      font: fontBold,
      color: ink,
    }
  );
  page.drawText(
    `Property: ${sanitizePdfText(params.serviceAddress || "Greater Sydney, NSW").slice(0, 48)}`,
    {
      x: margin + 12,
      y: rowY + 18,
      size: 8.4,
      font: fontRegular,
      color: muted,
    }
  );
  drawRightAlignedText(page, "1", colQtyRight, rowY + 28, 9.5, fontRegular, ink);
  drawRightAlignedText(
    page,
    formatAuCurrency(subtotalExGst),
    colUnitRight,
    rowY + 28,
    9.5,
    fontRegular,
    ink
  );
  drawRightAlignedText(
    page,
    formatAuCurrency(gstPortion),
    colGstRight,
    rowY + 28,
    9.5,
    fontRegular,
    ink
  );
  drawRightAlignedText(
    page,
    formatAuCurrency(params.totalAmount),
    colTotalRight,
    rowY + 28,
    10,
    fontBold,
    ink
  );

  // Totals Summary Box (Right-aligned)
  const totalsTop = rowY - 18;
  const totalsWidth = 248;
  const totalsX = width - margin - totalsWidth;

  page.drawText("Subtotal (ex. GST)", {
    x: totalsX,
    y: totalsTop - 10,
    size: 9.2,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(
    page,
    formatAuCurrency(subtotalExGst),
    colTotalRight,
    totalsTop - 10,
    9.2,
    fontRegular,
    ink
  );

  page.drawText("GST (10% — Taxable Supply)", {
    x: totalsX,
    y: totalsTop - 27,
    size: 9.2,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(
    page,
    `+ ${formatAuCurrency(gstPortion)}`,
    colTotalRight,
    totalsTop - 27,
    9.2,
    fontRegular,
    ink
  );

  // Highlighted Total Bar
  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 66,
    width: totalsWidth + 10,
    height: 30,
    color: brandTeal,
  });
  page.drawText("TOTAL AMOUNT (INCL. GST)", {
    x: totalsX,
    y: totalsTop - 55,
    size: 9.5,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(
    page,
    formatAuCurrency(params.totalAmount),
    colTotalRight,
    totalsTop - 55,
    11.5,
    fontBold,
    white
  );

  // Explicit ATO GST Compliance Statement (Left side beside totals)
  page.drawText("ATO GST DECLARATION", {
    x: margin,
    y: totalsTop - 10,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });
  const gstDeclLines = wrapPdfText(
    isTaxInvoice
      ? "All amounts are in Australian Dollars (AUD). Total price includes 10% Goods and Services Tax (GST) under A New Tax System (GST) Act 1999."
      : "All amounts are in Australian Dollars (AUD). Total price includes 10% GST. This document is a Quotation only and is not a Tax Invoice; an official Tax Invoice is issued upon payment.",
    fontRegular,
    8.2,
    totalsX - margin - 24
  );
  gstDeclLines.forEach((line, idx) => {
    page.drawText(line, {
      x: margin,
      y: totalsTop - 24 - idx * 11.5,
      size: 8.2,
      font: fontRegular,
      color: muted,
    });
  });

  // Advance Deposit Clause & Next Steps Callout Box
  const nextY = totalsTop - 168;
  page.drawRectangle({
    x: margin,
    y: nextY,
    width: contentWidth,
    height: 86,
    color: rgb(255 / 255, 251 / 255, 235 / 255),
    borderColor: rgb(253 / 255, 230 / 255, 138 / 255),
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin,
    y: nextY,
    width: 4,
    height: 86,
    color: gold,
  });
  page.drawText(
    "ADVANCE BOOKING DEPOSIT CLAUSE (A$100.00 + 10% GST = A$110.00 AUD)",
    {
      x: margin + 14,
      y: nextY + 65,
      size: 9.2,
      font: fontBold,
      color: deepTeal,
    }
  );
  page.drawText(
    "To confirm your booking, an advance deposit of A$100.00 + 10% GST (A$10.00) = A$110.00 AUD is required.",
    {
      x: margin + 14,
      y: nextY + 47,
      size: 8.6,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "This deposit is credited in full towards your final balance. Click 'Proceed Further' in your email to accept.",
    {
      x: margin + 14,
      y: nextY + 31,
      size: 8.6,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "Once accepted, our system automatically emails your secure 30-minute Square payment link & QR code.",
    {
      x: margin + 14,
      y: nextY + 15,
      size: 8.6,
      font: fontRegular,
      color: muted,
    }
  );

  // Page 1 Footer (with ABN & Registered Address)
  page.drawLine({
    start: { x: margin, y: 62 },
    end: { x: width - margin, y: 62 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    `${SUPPLIER.displayName}  |  ${SUPPLIER.abn}  |  ${SUPPLIER.shortAddress}  |  ${SUPPLIER.phone}  |  Page 1 of 2 (Terms on Page 2)`,
    {
      x: margin,
      y: 44,
      size: 7.8,
      font: fontRegular,
      color: muted,
    }
  );

  appendTermsAndConditionsPage(
    pdfDoc,
    fontRegular,
    fontBold,
    isTaxInvoice ? "Tax Invoice" : "Quotation",
    params.leadId
  );

  return pdfDoc.save();
}

/**
 * Generates an official Australian Government (ATO Section 29-70 GST Act 1999)
 * compliant PAID Tax Invoice PDF to attach to customer payment confirmation emails.
 */
export async function generatePaymentInvoicePdf(params: {
  invoiceNumber: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  customerAbn?: string | null;
  serviceType?: string | null;
  serviceAddress?: string | null;
  jobId?: string | null;
  leadId?: string | null;
  amountPaid: number;
  jobTotal?: number | null;
  paymentKind: string;
  paymentMethod: string;
  reference?: string | null;
  paidAt: string;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255); // #07222b
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255); // #0a6c7a
  const emerald = rgb(21 / 255, 128 / 255, 61 / 255); // #15803d
  const emeraldBg = rgb(240 / 255, 253 / 255, 244 / 255);
  const emeraldBorder = rgb(187 / 255, 247 / 255, 208 / 255);
  const gold = rgb(245 / 255, 184 / 255, 65 / 255); // #f5b841
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(100 / 255, 116 / 255, 139 / 255);
  const softBg = rgb(243 / 255, 248 / 255, 248 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);
  const white = rgb(1, 1, 1);

  const margin = 44;
  const contentWidth = width - margin * 2;

  // Top gold accent strip
  page.drawRectangle({
    x: 0,
    y: height - 6,
    width,
    height: 6,
    color: gold,
  });

  // Header band — ATO Mandatory Supplier Legal Name, ABN, Address & Contact
  page.drawRectangle({
    x: 0,
    y: height - 124,
    width,
    height: 118,
    color: deepTeal,
  });

  page.drawText(SUPPLIER.legalName, {
    x: margin,
    y: height - 42,
    size: 16.5,
    font: fontBold,
    color: white,
  });
  page.drawText(`${SUPPLIER.abn}  |  ${SUPPLIER.gstStatus}`, {
    x: margin,
    y: height - 60,
    size: 9.5,
    font: fontBold,
    color: gold,
  });
  page.drawText(SUPPLIER.address, {
    x: margin,
    y: height - 76,
    size: 8.8,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });
  page.drawText(
    `Phone: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}  |  ${SUPPLIER.website}`,
    {
      x: margin,
      y: height - 92,
      size: 8.5,
      font: fontRegular,
      color: rgb(186 / 255, 230 / 255, 253 / 255),
    }
  );

  // Right-side title & PAID stamp
  drawRightAlignedText(
    page,
    "TAX INVOICE",
    width - margin,
    height - 46,
    19,
    fontBold,
    gold
  );
  page.drawRectangle({
    x: width - margin - 88,
    y: height - 78,
    width: 88,
    height: 22,
    color: emerald,
  });
  page.drawText("PAID IN FULL", {
    x: width - margin - 76,
    y: height - 71,
    size: 9.2,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(
    page,
    "ATO Compliant Tax Receipt",
    width - margin,
    height - 96,
    8.2,
    fontRegular,
    rgb(186 / 255, 230 / 255, 253 / 255)
  );

  const paidDateStr = formatAuDate(params.paidAt);

  const kindLabel =
    params.paymentKind === "DEPOSIT"
      ? "Advance Booking Deposit (A$100 + 10% GST)"
      : params.paymentKind === "BALANCE"
        ? "Final Service Balance Payment"
        : "Cleaning Service Payment";

  const methodLabel =
    params.paymentMethod === "CASH_TO_CLEANER" ||
    params.paymentMethod === "HAND_CASH"
      ? "Hand Cash (Paid to Cleaner)"
      : params.paymentMethod === "CASH_TO_COMPANY"
        ? "Cash (Paid to Company)"
        : "Square Online Payment";

  // Metadata + Buyer two-column cards
  const boxTop = height - 144;
  const boxH = 108;
  const colW = (contentWidth - 14) / 2;

  // Left: Buyer / Billed To (ATO requirement for buyer identity)
  page.drawRectangle({
    x: margin,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText("BUYER / BILLED TO", {
    x: margin + 12,
    y: boxTop - 18,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36),
    {
      x: margin + 12,
      y: boxTop - 35,
      size: 11,
      font: fontBold,
      color: ink,
    }
  );
  let buyerY = boxTop - 50;
  if (params.customerEmail) {
    page.drawText(sanitizePdfText(params.customerEmail).slice(0, 40), {
      x: margin + 12,
      y: buyerY,
      size: 8.6,
      font: fontRegular,
      color: muted,
    });
    buyerY -= 13;
  }
  if (params.customerPhone) {
    page.drawText(`Phone: ${sanitizePdfText(params.customerPhone).slice(0, 28)}`, {
      x: margin + 12,
      y: buyerY,
      size: 8.6,
      font: fontRegular,
      color: muted,
    });
    buyerY -= 13;
  }
  if (params.serviceAddress) {
    page.drawText(sanitizePdfText(params.serviceAddress).slice(0, 42), {
      x: margin + 12,
      y: buyerY,
      size: 8.3,
      font: fontRegular,
      color: ink,
    });
    buyerY -= 13;
  }
  if (params.customerAbn) {
    page.drawText(`Buyer ABN: ${sanitizePdfText(params.customerAbn)}`, {
      x: margin + 12,
      y: buyerY,
      size: 8.3,
      font: fontBold,
      color: ink,
    });
  }

  // Right: Tax Invoice Details
  const rightX = margin + colW + 14;
  page.drawRectangle({
    x: rightX,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText("TAX INVOICE DETAILS", {
    x: rightX + 12,
    y: boxTop - 18,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });

  const metaRows: [string, string][] = [
    ["Invoice #", sanitizePdfText(params.invoiceNumber).slice(0, 24)],
    ["Issue / Paid Date", paidDateStr],
    [
      "Booking Ref",
      sanitizePdfText(params.jobId || params.leadId || params.invoiceNumber).slice(
        0,
        24
      ),
    ],
    ["Payment Method", sanitizePdfText(methodLabel).slice(0, 26)],
    [
      "Receipt Ref",
      sanitizePdfText(params.reference || params.invoiceNumber).slice(0, 24),
    ],
  ];

  metaRows.forEach(([label, val], idx) => {
    const ry = boxTop - 35 - idx * 14;
    page.drawText(label, {
      x: rightX + 12,
      y: ry,
      size: 8.3,
      font: fontRegular,
      color: muted,
    });
    page.drawText(val, {
      x: rightX + 94,
      y: ry,
      size: 8.3,
      font: fontBold,
      color: ink,
    });
  });

  // ATO-Compliant 5-Column Itemized Table
  const tableTop = boxTop - boxH - 24;
  page.drawRectangle({
    x: margin,
    y: tableTop - 26,
    width: contentWidth,
    height: 26,
    color: deepTeal,
  });

  const colQtyRight = width - margin - 215;
  const colUnitRight = width - margin - 140;
  const colGstRight = width - margin - 78;
  const colTotalRight = width - margin - 10;

  page.drawText("TAXABLE SUPPLY / DESCRIPTION", {
    x: margin + 12,
    y: tableTop - 16,
    size: 8.3,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, "QTY", colQtyRight, tableTop - 16, 8.3, fontBold, white);
  drawRightAlignedText(
    page,
    "UNIT (EX. GST)",
    colUnitRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    "GST (10%)",
    colGstRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    "TOTAL (AUD)",
    colTotalRight,
    tableTop - 16,
    8.3,
    fontBold,
    white
  );

  const subtotalExGst = Number((params.amountPaid / 1.1).toFixed(2));
  const gstPortion = Number((params.amountPaid - subtotalExGst).toFixed(2));

  // Item Row
  const rowH = 58;
  const rowY = tableTop - 26 - rowH;
  page.drawRectangle({
    x: margin,
    y: rowY,
    width: contentWidth,
    height: rowH,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizePdfText(kindLabel).slice(0, 44), {
    x: margin + 12,
    y: rowY + 36,
    size: 10.2,
    font: fontBold,
    color: ink,
  });
  page.drawText(
    sanitizePdfText(
      [params.serviceType || "Cleaning Service", params.serviceAddress]
        .filter(Boolean)
        .join(" - ")
    ).slice(0, 50),
    {
      x: margin + 12,
      y: rowY + 18,
      size: 8.4,
      font: fontRegular,
      color: muted,
    }
  );
  drawRightAlignedText(page, "1", colQtyRight, rowY + 28, 9.5, fontRegular, ink);
  drawRightAlignedText(
    page,
    formatAuCurrency(subtotalExGst),
    colUnitRight,
    rowY + 28,
    9.5,
    fontRegular,
    ink
  );
  drawRightAlignedText(
    page,
    formatAuCurrency(gstPortion),
    colGstRight,
    rowY + 28,
    9.5,
    fontRegular,
    ink
  );
  drawRightAlignedText(
    page,
    formatAuCurrency(params.amountPaid),
    colTotalRight,
    rowY + 28,
    10,
    fontBold,
    ink
  );

  // Totals Summary Box
  const totalsTop = rowY - 18;
  const totalsWidth = 248;
  const totalsX = width - margin - totalsWidth;

  page.drawText("Subtotal (ex. GST)", {
    x: totalsX,
    y: totalsTop - 10,
    size: 9.2,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(
    page,
    formatAuCurrency(subtotalExGst),
    colTotalRight,
    totalsTop - 10,
    9.2,
    fontRegular,
    ink
  );

  page.drawText("GST (10% — Taxable Supply)", {
    x: totalsX,
    y: totalsTop - 27,
    size: 9.2,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(
    page,
    `+ ${formatAuCurrency(gstPortion)}`,
    colTotalRight,
    totalsTop - 27,
    9.2,
    fontRegular,
    ink
  );

  // Highlighted Paid Total Bar
  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 66,
    width: totalsWidth + 10,
    height: 30,
    color: emerald,
  });
  page.drawText("TOTAL PAID (INCL. GST)", {
    x: totalsX,
    y: totalsTop - 55,
    size: 9.5,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(
    page,
    formatAuCurrency(params.amountPaid),
    colTotalRight,
    totalsTop - 55,
    11.5,
    fontBold,
    white
  );

  page.drawText("Balance Due on This Tax Invoice", {
    x: totalsX,
    y: totalsTop - 82,
    size: 8.6,
    font: fontBold,
    color: muted,
  });
  drawRightAlignedText(
    page,
    "A$0.00",
    colTotalRight,
    totalsTop - 82,
    8.8,
    fontBold,
    emerald
  );

  // Explicit ATO GST Declaration on Left
  page.drawText("ATO TAX INVOICE DECLARATION", {
    x: margin,
    y: totalsTop - 10,
    size: 8.2,
    font: fontBold,
    color: brandTeal,
  });
  const atoLines = wrapPdfText(
    "All amounts are in Australian Dollars (AUD). Total price includes 10% Goods and Services Tax (GST) under A New Tax System (Goods and Services Tax) Act 1999 (Cth). Please retain this Tax Invoice for your tax and accounting records.",
    fontRegular,
    8.2,
    totalsX - margin - 24
  );
  atoLines.forEach((line, idx) => {
    page.drawText(line, {
      x: margin,
      y: totalsTop - 24 - idx * 11.5,
      size: 8.2,
      font: fontRegular,
      color: muted,
    });
  });

  // Paid Confirmation Callout Box
  const noteY = totalsTop - 166;
  page.drawRectangle({
    x: margin,
    y: noteY,
    width: contentWidth,
    height: 66,
    color: emeraldBg,
    borderColor: emeraldBorder,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin,
    y: noteY,
    width: 4,
    height: 66,
    color: emerald,
  });
  page.drawText("PAYMENT RECEIVED — THANK YOU FOR CHOOSING SQUEAKY KLEANERS", {
    x: margin + 14,
    y: noteY + 45,
    size: 9.2,
    font: fontBold,
    color: emerald,
  });
  page.drawText(
    params.paymentKind === "DEPOSIT"
      ? "Your advance deposit has been received and your booking is confirmed. This deposit is deducted from your final balance."
      : "Your payment has been received in full. Please retain this official ATO-compliant Tax Invoice for your records.",
    {
      x: margin + 14,
      y: noteY + 27,
      size: 8.5,
      font: fontRegular,
      color: ink,
    }
  );
  if (params.jobTotal && params.jobTotal > 0 && params.paymentKind === "DEPOSIT") {
    const estRemaining = Math.max(
      0,
      Number((params.jobTotal - params.amountPaid).toFixed(2))
    );
    page.drawText(
      `Total Quoted Job Value: ${formatAuCurrency(params.jobTotal)} AUD  |  Estimated Remaining Balance on Completion: ${formatAuCurrency(estRemaining)} AUD`,
      {
        x: margin + 14,
        y: noteY + 11,
        size: 8.3,
        font: fontBold,
        color: muted,
      }
    );
  }

  // Page 1 Footer (with ABN & Registered Address)
  page.drawLine({
    start: { x: margin, y: 62 },
    end: { x: width - margin, y: 62 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    `${SUPPLIER.displayName}  |  ${SUPPLIER.abn}  |  ${SUPPLIER.shortAddress}  |  ${SUPPLIER.phone}  |  Page 1 of 2 (Terms on Page 2)`,
    {
      x: margin,
      y: 44,
      size: 7.8,
      font: fontRegular,
      color: muted,
    }
  );

  appendTermsAndConditionsPage(
    pdfDoc,
    fontRegular,
    fontBold,
    "Tax Invoice",
    params.invoiceNumber
  );

  return pdfDoc.save();
}

export async function buildPaymentInvoiceAttachment(
  params: Parameters<typeof generatePaymentInvoicePdf>[0]
): Promise<
  { filename: string; contentType: string; base64: string }[] | undefined
> {
  try {
    const pdfBytes = await generatePaymentInvoicePdf(params);
    const safeNum = params.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "");
    return [
      {
        filename: `Squeaky-Kleaners-Tax-Invoice-${safeNum || "Paid"}.pdf`,
        contentType: "application/pdf",
        base64: Buffer.from(pdfBytes).toString("base64"),
      },
    ];
  } catch {
    return undefined;
  }
}
