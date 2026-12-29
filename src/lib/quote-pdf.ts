import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { BRAND_LOGO_PNG_BASE64 } from "@/lib/brand-logo-b64";
import {
  buildItemizedQuoteRows,
  parseQuoteScopeDetails,
  parseScopeItemEntry,
} from "@/lib/quote-scope";
import {
  isSquareSandboxMode,
  SQUARE_SANDBOX_PDF_NOTICE,
} from "@/lib/square-mode";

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

async function embedBrandLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  try {
    const bytes = Buffer.from(BRAND_LOGO_PNG_BASE64, "base64");
    return await pdfDoc.embedPng(bytes);
  } catch {
    return null;
  }
}

function sanitizePdfText(value: string): string {
  return value
    .replace(/×/g, "x")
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

function drawSandboxPdfBannerIfNeeded(
  page: PDFPage,
  margin: number,
  yBottom: number,
  contentWidth: number,
  fontBold: PDFFont
) {
  if (!isSquareSandboxMode()) return;
  page.drawRectangle({
    x: margin,
    y: yBottom,
    width: contentWidth,
    height: 15,
    color: rgb(254 / 255, 242 / 255, 242 / 255),
    borderColor: rgb(220 / 255, 38 / 255, 38 / 255),
    borderWidth: 0.9,
  });
  page.drawText(sanitizePdfText(SQUARE_SANDBOX_PDF_NOTICE), {
    x: margin + 8,
    y: yBottom + 4.5,
    size: 7.3,
    font: fontBold,
    color: rgb(153 / 255, 27 / 255, 27 / 255),
  });
}

function drawScopeBreakdownCard(
  page: PDFPage,
  scope: ReturnType<typeof parseQuoteScopeDetails>,
  margin: number,
  topY: number,
  contentWidth: number,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  options?: { omitItems?: boolean }
): number {
  if (!scope.hasDetails) return topY;

  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255);
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(71 / 255, 85 / 255, 105 / 255);
  const softBg = rgb(243 / 255, 248 / 255, 248 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);

  const showItems = !options?.omitItems && scope.items.length > 0;
  const itemRowsCount = showItems
    ? Math.ceil(Math.min(scope.items.length, 10) / 2)
    : 0;

  const metaLines: string[] = [];
  if (scope.websiteRef) metaLines.push(`Website Ref: ${scope.websiteRef}`);
  if (scope.floor) metaLines.push(`Floor / Access: ${scope.floor}`);
  if (scope.parking) metaLines.push(`Parking: ${scope.parking}`);
  if (scope.timing) metaLines.push(`Timing: ${scope.timing}`);
  if (scope.extra) metaLines.push(`Extra Notes: ${scope.extra}`);
  if (scope.plainNote) metaLines.push(`Service Details: ${scope.plainNote}`);

  if (!showItems && metaLines.length === 0) return topY;

  const wrappedMeta =
    metaLines.length > 0
      ? wrapPdfText(metaLines.join("   |   "), fontRegular, 7.9, contentWidth - 20).slice(0, 3)
      : [];

  const cardH =
    20 +
    (itemRowsCount > 0 ? itemRowsCount * 11 + 4 : 0) +
    (wrappedMeta.length > 0 ? wrappedMeta.length * 10.5 + 4 : 0);

  const cardBottom = topY - 8 - cardH;
  page.drawRectangle({
    x: margin,
    y: cardBottom,
    width: contentWidth,
    height: cardH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 0.9,
  });

  let y = cardBottom + cardH - 13;
  page.drawText(
    showItems
      ? "INCLUDED ITEMS & ACCESS DETAILS BREAKDOWN"
      : "BOOKING ACCESS, PARKING & TIMING DETAILS",
    {
      x: margin + 10,
      y,
      size: 7.8,
      font: fontBold,
      color: brandTeal,
    }
  );
  y -= 12;

  if (showItems) {
    const colW = (contentWidth - 24) / 2;
    const shown = scope.items.slice(0, 10).map((raw) => {
      const parsed = parseScopeItemEntry(raw);
      const priceSuffix =
        parsed.unitPriceExGst !== null
          ? ` (A$${(parsed.unitPriceExGst * parsed.qty).toFixed(0)} ex GST)`
          : "";
      return `- ${sanitizePdfText(raw)}${priceSuffix}`.slice(0, 44);
    });
    for (let i = 0; i < shown.length; i += 2) {
      page.drawText(shown[i], {
        x: margin + 10,
        y,
        size: 7.8,
        font: fontBold,
        color: ink,
      });
      if (shown[i + 1]) {
        page.drawText(shown[i + 1], {
          x: margin + 14 + colW,
          y,
          size: 7.8,
          font: fontBold,
          color: ink,
        });
      }
      y -= 11;
    }
    y -= 2;
  }

  for (const ml of wrappedMeta) {
    page.drawText(ml, {
      x: margin + 10,
      y,
      size: 7.9,
      font: fontRegular,
      color: muted,
    });
    y -= 10.5;
  }

  return cardBottom;
}

function appendTermsAndConditionsPage(
  pdfDoc: PDFDocument,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  logoImage: PDFImage | null,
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

  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: gold });
  page.drawRectangle({
    x: 0,
    y: height - 86,
    width,
    height: 80,
    color: deepTeal,
  });

  let headerTextX = margin;
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin,
      y: height - 68,
      width: 42,
      height: 42,
    });
    headerTextX = margin + 52;
  }

  page.drawText(`${SUPPLIER.legalName} — TERMS & CONDITIONS`, {
    x: headerTextX,
    y: height - 40,
    size: 12.5,
    font: fontBold,
    color: gold,
  });
  page.drawText(
    `${SUPPLIER.abn} (${SUPPLIER.gstStatus})  |  ${sanitizePdfText(docLabel)} Ref: ${sanitizePdfText(refId)}  |  Page 2 of 2`,
    {
      x: headerTextX,
      y: height - 59,
      size: 8.5,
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
 * Quotation PDF (or unpaid Tax Invoice fallback) with embedded Squeaky Kleaners
 * logo and full itemized scope details (Items, Floor/Stairs labour, Parking, Timing).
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
  notes?: string | null;
  totalAmount: number;
  issuedAt: string;
  approvalUrl: string;
  validDays?: number;
  documentKind?: "QUOTATION" | "TAX_INVOICE";
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const [fontRegular, fontBold, logoImage] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    embedBrandLogo(pdfDoc),
  ]);

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255);
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255);
  const gold = rgb(245 / 255, 184 / 255, 65 / 255);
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

  // Top gold accent strip + Deep Teal Header Band
  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: gold });
  page.drawRectangle({
    x: 0,
    y: height - 124,
    width,
    height: 118,
    color: deepTeal,
  });

  // Company Logo + Supplier Legal Details
  let supplierTextX = margin;
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin,
      y: height - 96,
      width: 58,
      height: 58,
    });
    supplierTextX = margin + 68;
  }

  page.drawText(SUPPLIER.legalName, {
    x: supplierTextX,
    y: height - 42,
    size: 15,
    font: fontBold,
    color: white,
  });
  page.drawText(`${SUPPLIER.abn}  |  ${SUPPLIER.gstStatus}`, {
    x: supplierTextX,
    y: height - 59,
    size: 9,
    font: fontBold,
    color: gold,
  });
  page.drawText(SUPPLIER.address, {
    x: supplierTextX,
    y: height - 74,
    size: 8.4,
    font: fontRegular,
    color: rgb(186 / 255, 218 / 255, 224 / 255),
  });
  page.drawText(
    `Phone: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}`,
    {
      x: supplierTextX,
      y: height - 89,
      size: 8.2,
      font: fontRegular,
      color: rgb(186 / 255, 218 / 255, 224 / 255),
    }
  );

  // Right-side Document Title & Metadata
  drawRightAlignedText(page, docTitle, width - margin, height - 44, 17.5, fontBold, gold);
  drawRightAlignedText(
    page,
    `${isTaxInvoice ? "Invoice" : "Quote"} Ref: ${sanitizePdfText(params.leadId)}`,
    width - margin,
    height - 64,
    9,
    fontBold,
    white
  );
  drawRightAlignedText(
    page,
    `Date of Issue: ${issueDateAu}`,
    width - margin,
    height - 79,
    8.5,
    fontRegular,
    rgb(186 / 255, 218 / 255, 224 / 255)
  );
  drawRightAlignedText(
    page,
    isTaxInvoice
      ? `Due Date: ${params.preferredDate ? formatAuDate(params.preferredDate) : "Upon Completion"}`
      : `Valid Until: ${validUntilAu} (${validDays} Days)`,
    width - margin,
    height - 94,
    8.5,
    fontRegular,
    rgb(186 / 255, 218 / 255, 224 / 255)
  );

  // Sandbox Test Mode notice (automatically removed when SQUARE_ENVIRONMENT=production)
  drawSandboxPdfBannerIfNeeded(page, margin, height - 137, contentWidth, fontBold);

  // Two-column Customer & Service Details Cards
  const boxTop = height - 140;
  const boxH = 96;
  const colW = (contentWidth - 14) / 2;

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
    y: boxTop - 16,
    size: 8,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36),
    {
      x: margin + 12,
      y: boxTop - 32,
      size: 11,
      font: fontBold,
      color: ink,
    }
  );
  let leftY = boxTop - 47;
  if (params.customerEmail) {
    page.drawText(`Email: ${sanitizePdfText(params.customerEmail).slice(0, 38)}`, {
      x: margin + 12,
      y: leftY,
      size: 8.4,
      font: fontRegular,
      color: muted,
    });
    leftY -= 13;
  }
  if (params.customerPhone) {
    page.drawText(`Phone: ${sanitizePdfText(params.customerPhone).slice(0, 28)}`, {
      x: margin + 12,
      y: leftY,
      size: 8.4,
      font: fontRegular,
      color: muted,
    });
    leftY -= 13;
  }
  if (params.customerAbn) {
    page.drawText(`Client ABN: ${sanitizePdfText(params.customerAbn)}`, {
      x: margin + 12,
      y: leftY,
      size: 8.4,
      font: fontBold,
      color: ink,
    });
  }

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
    y: boxTop - 16,
    size: 8,
    font: fontBold,
    color: brandTeal,
  });
  const addrLines = wrapPdfText(
    params.serviceAddress || "Greater Sydney, NSW",
    fontBold,
    9,
    colW - 24
  ).slice(0, 2);
  let rightY = boxTop - 32;
  for (const line of addrLines) {
    page.drawText(line, {
      x: rightX + 12,
      y: rightY,
      size: 9,
      font: fontBold,
      color: ink,
    });
    rightY -= 12.5;
  }
  page.drawText(`Preferred Date: ${formatAuDate(params.preferredDate)}`, {
    x: rightX + 12,
    y: Math.min(rightY - 1, boxTop - 60),
    size: 8.4,
    font: fontRegular,
    color: muted,
  });
  page.drawText("Advance Deposit: A$110.00 (incl. 10% GST)", {
    x: rightX + 12,
    y: Math.min(rightY - 14, boxTop - 73),
    size: 8.4,
    font: fontRegular,
    color: muted,
  });
  page.drawText("Tax Basis: Taxable Supply (10% GST Included)", {
    x: rightX + 12,
    y: Math.min(rightY - 27, boxTop - 86),
    size: 8,
    font: fontBold,
    color: brandTeal,
  });

  // Parse scope & build ATO 5-Column Itemized Rows
  const scope = parseQuoteScopeDetails(params.notes);
  const lineItems = buildItemizedQuoteRows({
    serviceTitle: params.serviceType || "Cleaning Service",
    serviceAddress: params.serviceAddress,
    totalInclGst: params.totalAmount,
    scope,
  });

  const tableTop = boxTop - boxH - 18;
  page.drawRectangle({
    x: margin,
    y: tableTop - 24,
    width: contentWidth,
    height: 24,
    color: deepTeal,
  });

  const colQtyRight = width - margin - 210;
  const colUnitRight = width - margin - 138;
  const colGstRight = width - margin - 76;
  const colTotalRight = width - margin - 10;
  const descMaxWidth = colQtyRight - (margin + 12) - 18;

  page.drawText("TAXABLE SUPPLY / ITEMIZED SCOPE", {
    x: margin + 12,
    y: tableTop - 15,
    size: 8.1,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, "QTY", colQtyRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "EX. GST", colUnitRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "GST (10%)", colGstRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "TOTAL (AUD)", colTotalRight, tableTop - 15, 8.1, fontBold, white);

  let cursorY = tableTop - 24;
  const isCompactTable = lineItems.length >= 4;
  const visibleItems = lineItems.slice(0, 10);
  for (const item of visibleItems) {
    const subLines = item.subtitle
      ? wrapPdfText(item.subtitle, fontRegular, isCompactTable ? 7.4 : 8, descMaxWidth).slice(
          0,
          isCompactTable ? 1 : 3
        )
      : [];
    const rowH = isCompactTable
      ? Math.max(21, subLines.length > 0 ? 29 : 21)
      : Math.max(38, 24 + subLines.length * 10.5);
    const rowBottom = cursorY - rowH;

    page.drawRectangle({
      x: margin,
      y: rowBottom,
      width: contentWidth,
      height: rowH,
      color: white,
      borderColor: borderCol,
      borderWidth: 1,
    });

    page.drawText(sanitizePdfText(item.title).slice(0, 50), {
      x: margin + 12,
      y: subLines.length > 0 ? cursorY - (isCompactTable ? 11.5 : 15) : rowBottom + rowH / 2 - 3,
      size: isCompactTable ? 8.8 : 9.8,
      font: fontBold,
      color: ink,
    });
    subLines.forEach((sl, idx) => {
      page.drawText(sl, {
        x: margin + 12,
        y: cursorY - (isCompactTable ? 21 : 27) - idx * 10.5,
        size: isCompactTable ? 7.4 : 8,
        font: fontRegular,
        color: muted,
      });
    });

    const midY = rowBottom + rowH / 2 - 3;
    const numSize = isCompactTable ? 8.4 : 9;
    drawRightAlignedText(page, item.qty, colQtyRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.unitExGst), colUnitRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.gst), colGstRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.totalInclGst), colTotalRight, midY, isCompactTable ? 8.8 : 9.5, fontBold, ink);

    cursorY = rowBottom;
  }

  // Full Structured Scope & Access Breakdown Card (omit duplicate item bullets when already itemized above)
  cursorY = drawScopeBreakdownCard(
    page,
    scope,
    margin,
    cursorY,
    contentWidth,
    fontRegular,
    fontBold,
    { omitItems: scope.items.length > 0 && lineItems.length >= scope.items.length }
  );

  // Totals Summary Box
  const totalsTop = cursorY - 14;
  const totalsWidth = 248;
  const totalsX = width - margin - totalsWidth;
  const subtotalExGst = Number((params.totalAmount / 1.1).toFixed(2));
  const gstPortion = Number((params.totalAmount - subtotalExGst).toFixed(2));

  page.drawText("Subtotal (ex. GST)", {
    x: totalsX,
    y: totalsTop - 10,
    size: 9,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(page, formatAuCurrency(subtotalExGst), colTotalRight, totalsTop - 10, 9, fontRegular, ink);

  page.drawText("GST (10% — Taxable Supply)", {
    x: totalsX,
    y: totalsTop - 26,
    size: 9,
    font: fontRegular,
    color: muted,
  });
  drawRightAlignedText(page, `+ ${formatAuCurrency(gstPortion)}`, colTotalRight, totalsTop - 26, 9, fontRegular, ink);

  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 62,
    width: totalsWidth + 10,
    height: 28,
    color: brandTeal,
  });
  page.drawText("OVERALL TOTAL (INCL. GST)", {
    x: totalsX,
    y: totalsTop - 52,
    size: 9.2,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, formatAuCurrency(params.totalAmount), colTotalRight, totalsTop - 52, 11.2, fontBold, white);

  // Explicit ATO GST Declaration on Left
  page.drawText("ATO GST DECLARATION", {
    x: margin,
    y: totalsTop - 10,
    size: 8,
    font: fontBold,
    color: brandTeal,
  });
  const gstDeclLines = wrapPdfText(
    isTaxInvoice
      ? "All amounts are in Australian Dollars (AUD). Total price includes 10% Goods and Services Tax (GST) under A New Tax System (GST) Act 1999."
      : "All amounts are in Australian Dollars (AUD). Total price includes 10% GST. This document is a Quotation only and is not a Tax Invoice; an official Tax Invoice is issued upon payment.",
    fontRegular,
    8,
    totalsX - margin - 24
  );
  gstDeclLines.forEach((line, idx) => {
    page.drawText(line, {
      x: margin,
      y: totalsTop - 23 - idx * 11,
      size: 8,
      font: fontRegular,
      color: muted,
    });
  });

  // Advance Deposit Clause Box (anchored safely above footer)
  const nextY = Math.max(82, Math.min(totalsTop - 156, 175));
  page.drawRectangle({
    x: margin,
    y: nextY,
    width: contentWidth,
    height: 76,
    color: rgb(255 / 255, 251 / 255, 235 / 255),
    borderColor: rgb(253 / 255, 230 / 255, 138 / 255),
    borderWidth: 1,
  });
  page.drawRectangle({ x: margin, y: nextY, width: 4, height: 76, color: gold });
  page.drawText(
    "ADVANCE BOOKING DEPOSIT CLAUSE (A$100.00 + 10% GST = A$110.00 AUD)",
    {
      x: margin + 14,
      y: nextY + 57,
      size: 8.8,
      font: fontBold,
      color: deepTeal,
    }
  );
  page.drawText(
    "To confirm your booking, an advance deposit of A$100.00 + 10% GST (A$10.00) = A$110.00 AUD is required.",
    {
      x: margin + 14,
      y: nextY + 41,
      size: 8.3,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "Deducted in full from your final balance. Click 'Proceed Further' in your email to receive your Square payment link.",
    {
      x: margin + 14,
      y: nextY + 26,
      size: 8.3,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "Questions or need to adjust items? Reply to sales@squeakykleaners.com.au or call 02 9070 3139.",
    {
      x: margin + 14,
      y: nextY + 11,
      size: 8.1,
      font: fontRegular,
      color: muted,
    }
  );

  // Page 1 Footer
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
    logoImage,
    isTaxInvoice ? "Tax Invoice" : "Quotation",
    params.leadId
  );

  return pdfDoc.save();
}

/**
 * Generates an official Australian Government (ATO Section 29-70 GST Act 1999)
 * compliant PAID Tax Invoice PDF with embedded Squeaky Kleaners logo and
 * itemized job scope details.
 */
export async function generatePaymentInvoicePdf(params: {
  invoiceNumber: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  customerAbn?: string | null;
  serviceType?: string | null;
  serviceAddress?: string | null;
  notes?: string | null;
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

  const [fontRegular, fontBold, logoImage] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    embedBrandLogo(pdfDoc),
  ]);

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255);
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255);
  const emerald = rgb(21 / 255, 128 / 255, 61 / 255);
  const emeraldBg = rgb(240 / 255, 253 / 255, 244 / 255);
  const emeraldBorder = rgb(187 / 255, 247 / 255, 208 / 255);
  const gold = rgb(245 / 255, 184 / 255, 65 / 255);
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(100 / 255, 116 / 255, 139 / 255);
  const softBg = rgb(243 / 255, 248 / 255, 248 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);
  const white = rgb(1, 1, 1);

  const margin = 44;
  const contentWidth = width - margin * 2;

  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: gold });
  page.drawRectangle({
    x: 0,
    y: height - 124,
    width,
    height: 118,
    color: deepTeal,
  });

  // Company Logo + Supplier Legal Details
  let supplierTextX = margin;
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin,
      y: height - 96,
      width: 58,
      height: 58,
    });
    supplierTextX = margin + 68;
  }

  page.drawText(SUPPLIER.legalName, {
    x: supplierTextX,
    y: height - 42,
    size: 15,
    font: fontBold,
    color: white,
  });
  page.drawText(`${SUPPLIER.abn}  |  ${SUPPLIER.gstStatus}`, {
    x: supplierTextX,
    y: height - 59,
    size: 9,
    font: fontBold,
    color: gold,
  });
  page.drawText(SUPPLIER.address, {
    x: supplierTextX,
    y: height - 74,
    size: 8.4,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });
  page.drawText(`Phone: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}`, {
    x: supplierTextX,
    y: height - 89,
    size: 8.2,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });

  // Right-side title & PAID stamp
  drawRightAlignedText(page, "TAX INVOICE", width - margin, height - 46, 18.5, fontBold, gold);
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

  // Sandbox Test Mode notice (automatically removed when SQUARE_ENVIRONMENT=production)
  drawSandboxPdfBannerIfNeeded(page, margin, height - 137, contentWidth, fontBold);

  // Metadata + Buyer two-column cards
  const boxTop = height - 140;
  const boxH = 100;
  const colW = (contentWidth - 14) / 2;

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
    y: boxTop - 16,
    size: 8,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36),
    {
      x: margin + 12,
      y: boxTop - 32,
      size: 11,
      font: fontBold,
      color: ink,
    }
  );
  let buyerY = boxTop - 46;
  if (params.customerEmail) {
    page.drawText(sanitizePdfText(params.customerEmail).slice(0, 40), {
      x: margin + 12,
      y: buyerY,
      size: 8.4,
      font: fontRegular,
      color: muted,
    });
    buyerY -= 12.5;
  }
  if (params.customerPhone) {
    page.drawText(`Phone: ${sanitizePdfText(params.customerPhone).slice(0, 28)}`, {
      x: margin + 12,
      y: buyerY,
      size: 8.4,
      font: fontRegular,
      color: muted,
    });
    buyerY -= 12.5;
  }
  if (params.serviceAddress) {
    page.drawText(sanitizePdfText(params.serviceAddress).slice(0, 42), {
      x: margin + 12,
      y: buyerY,
      size: 8.1,
      font: fontRegular,
      color: ink,
    });
    buyerY -= 12.5;
  }
  if (params.customerAbn) {
    page.drawText(`Buyer ABN: ${sanitizePdfText(params.customerAbn)}`, {
      x: margin + 12,
      y: buyerY,
      size: 8.1,
      font: fontBold,
      color: ink,
    });
  }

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
    y: boxTop - 16,
    size: 8,
    font: fontBold,
    color: brandTeal,
  });

  const metaRows: [string, string][] = [
    ["Invoice #", sanitizePdfText(params.invoiceNumber).slice(0, 24)],
    ["Issue / Paid Date", paidDateStr],
    ["Booking Ref", sanitizePdfText(params.jobId || params.leadId || params.invoiceNumber).slice(0, 24)],
    ["Payment Method", sanitizePdfText(methodLabel).slice(0, 26)],
    ["Receipt Ref", sanitizePdfText(params.reference || params.invoiceNumber).slice(0, 24)],
  ];

  metaRows.forEach(([label, val], idx) => {
    const ry = boxTop - 32 - idx * 13.5;
    page.drawText(label, { x: rightX + 12, y: ry, size: 8.2, font: fontRegular, color: muted });
    page.drawText(val, { x: rightX + 94, y: ry, size: 8.2, font: fontBold, color: ink });
  });

  // ATO 5-Column Itemized Table
  const scope = parseQuoteScopeDetails(params.notes);
  const tableTop = boxTop - boxH - 18;
  page.drawRectangle({
    x: margin,
    y: tableTop - 24,
    width: contentWidth,
    height: 24,
    color: deepTeal,
  });

  const colQtyRight = width - margin - 210;
  const colUnitRight = width - margin - 138;
  const colGstRight = width - margin - 76;
  const colTotalRight = width - margin - 10;
  const descMaxWidth = colQtyRight - (margin + 12) - 18;

  page.drawText("TAXABLE SUPPLY / DESCRIPTION", {
    x: margin + 12,
    y: tableTop - 15,
    size: 8.1,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, "QTY", colQtyRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "EX. GST", colUnitRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "GST (10%)", colGstRight, tableTop - 15, 8.1, fontBold, white);
  drawRightAlignedText(page, "TOTAL (AUD)", colTotalRight, tableTop - 15, 8.1, fontBold, white);

  const subtotalExGst = Number((params.amountPaid / 1.1).toFixed(2));
  const gstPortion = Number((params.amountPaid - subtotalExGst).toFixed(2));

  const descParts = [
    params.serviceType || "Cleaning Service",
    scope.items.length > 0 ? `Items: ${scope.items.join(", ")}` : "",
    scope.floor ? `Floor: ${scope.floor}` : "",
    scope.parking ? `Parking: ${scope.parking}` : "",
    scope.timing ? `Timing: ${scope.timing}` : "",
    scope.websiteRef ? `Ref: ${scope.websiteRef}` : "",
  ].filter(Boolean);
  const subLines = wrapPdfText(descParts.join(" | "), fontRegular, 8, descMaxWidth).slice(0, 4);
  const rowH = Math.max(46, 26 + subLines.length * 10.5);
  const rowY = tableTop - 24 - rowH;

  page.drawRectangle({
    x: margin,
    y: rowY,
    width: contentWidth,
    height: rowH,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizePdfText(kindLabel).slice(0, 48), {
    x: margin + 12,
    y: tableTop - 24 - 15,
    size: 10,
    font: fontBold,
    color: ink,
  });
  subLines.forEach((sl, idx) => {
    page.drawText(sl, {
      x: margin + 12,
      y: tableTop - 24 - 27 - idx * 10.5,
      size: 8,
      font: fontRegular,
      color: muted,
    });
  });

  const midY = rowY + rowH / 2 - 3;
  drawRightAlignedText(page, "1", colQtyRight, midY, 9, fontRegular, ink);
  drawRightAlignedText(page, formatAuCurrency(subtotalExGst), colUnitRight, midY, 9, fontRegular, ink);
  drawRightAlignedText(page, formatAuCurrency(gstPortion), colGstRight, midY, 9, fontRegular, ink);
  drawRightAlignedText(page, formatAuCurrency(params.amountPaid), colTotalRight, midY, 9.8, fontBold, ink);

  // Full Structured Scope & Itemized Breakdown Card on Tax Invoice PDF
  const afterScopeY = drawScopeBreakdownCard(
    page,
    scope,
    margin,
    rowY,
    contentWidth,
    fontRegular,
    fontBold
  );

  // Totals Summary Box
  const totalsTop = afterScopeY - 14;
  const totalsWidth = 248;
  const totalsX = width - margin - totalsWidth;

  page.drawText("Subtotal (ex. GST)", { x: totalsX, y: totalsTop - 10, size: 9, font: fontRegular, color: muted });
  drawRightAlignedText(page, formatAuCurrency(subtotalExGst), colTotalRight, totalsTop - 10, 9, fontRegular, ink);

  page.drawText("GST (10% — Taxable Supply)", { x: totalsX, y: totalsTop - 26, size: 9, font: fontRegular, color: muted });
  drawRightAlignedText(page, `+ ${formatAuCurrency(gstPortion)}`, colTotalRight, totalsTop - 26, 9, fontRegular, ink);

  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 62,
    width: totalsWidth + 10,
    height: 28,
    color: emerald,
  });
  page.drawText("TOTAL PAID (INCL. GST)", { x: totalsX, y: totalsTop - 52, size: 9.2, font: fontBold, color: white });
  drawRightAlignedText(page, formatAuCurrency(params.amountPaid), colTotalRight, totalsTop - 52, 11.2, fontBold, white);

  page.drawText("Balance Due on This Tax Invoice", { x: totalsX, y: totalsTop - 78, size: 8.4, font: fontBold, color: muted });
  drawRightAlignedText(page, "A$0.00", colTotalRight, totalsTop - 78, 8.6, fontBold, emerald);

  // Explicit ATO GST Declaration on Left
  page.drawText("ATO TAX INVOICE DECLARATION", { x: margin, y: totalsTop - 10, size: 8, font: fontBold, color: brandTeal });
  const atoLines = wrapPdfText(
    "All amounts are in Australian Dollars (AUD). Total price includes 10% Goods and Services Tax (GST) under A New Tax System (Goods and Services Tax) Act 1999 (Cth). Please retain this Tax Invoice for your tax and accounting records.",
    fontRegular,
    8,
    totalsX - margin - 24
  );
  atoLines.forEach((line, idx) => {
    page.drawText(line, { x: margin, y: totalsTop - 23 - idx * 11, size: 8, font: fontRegular, color: muted });
  });

  // Paid Confirmation Callout Box
  const noteY = Math.max(82, Math.min(totalsTop - 160, 175));
  page.drawRectangle({
    x: margin,
    y: noteY,
    width: contentWidth,
    height: 66,
    color: emeraldBg,
    borderColor: emeraldBorder,
    borderWidth: 1,
  });
  page.drawRectangle({ x: margin, y: noteY, width: 4, height: 66, color: emerald });
  page.drawText("PAYMENT RECEIVED — THANK YOU FOR CHOOSING SQUEAKY KLEANERS", {
    x: margin + 14,
    y: noteY + 45,
    size: 9,
    font: fontBold,
    color: emerald,
  });
  page.drawText(
    params.paymentKind === "DEPOSIT"
      ? "Your advance deposit has been received and your booking is confirmed. This deposit is deducted from your final balance."
      : "Your payment has been received in full. Please retain this official ATO-compliant Tax Invoice for your records.",
    { x: margin + 14, y: noteY + 27, size: 8.3, font: fontRegular, color: ink }
  );
  if (params.jobTotal && params.jobTotal > 0 && params.paymentKind === "DEPOSIT") {
    const estRemaining = Math.max(0, Number((params.jobTotal - params.amountPaid).toFixed(2)));
    page.drawText(
      `Overall Quoted Job Total: ${formatAuCurrency(params.jobTotal)} AUD  |  Estimated Remaining Balance on Completion: ${formatAuCurrency(estRemaining)} AUD`,
      { x: margin + 14, y: noteY + 11, size: 8.1, font: fontBold, color: muted }
    );
  }

  // Page 1 Footer
  page.drawLine({
    start: { x: margin, y: 62 },
    end: { x: width - margin, y: 62 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    `${SUPPLIER.displayName}  |  ${SUPPLIER.abn}  |  ${SUPPLIER.shortAddress}  |  ${SUPPLIER.phone}  |  Page 1 of 2 (Terms on Page 2)`,
    { x: margin, y: 44, size: 7.8, font: fontRegular, color: muted }
  );

  appendTermsAndConditionsPage(
    pdfDoc,
    fontRegular,
    fontBold,
    logoImage,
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

export interface FinalInvoicePaymentLine {
  kind: string; // DEPOSIT | BALANCE | ADJUSTMENT
  method: string; // ONLINE | HAND_CASH | CASH_TO_CLEANER | CASH_TO_COMPANY
  amount: number;
  paidAt: string;
  reference?: string | null;
}

/**
 * Generates a complete, ATO-compliant Final Job Tax Invoice PDF on job completion
 * showing the Squeaky Kleaners logo, itemized scope, overall total (ex. GST + 10% GST),
 * and full payment breakdown (Advance Deposit + Final Balance + Total Paid + Balance Due).
 */
export async function generateFinalJobSummaryInvoicePdf(params: {
  invoiceNumber: string;
  jobId: string;
  leadId?: string | null;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  serviceType: string;
  serviceAddress: string;
  scheduledDate?: string | null;
  notes?: string | null;
  jobTotal: number;
  payments: FinalInvoicePaymentLine[];
  issuedAt: string;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const [fontRegular, fontBold, logoImage] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    embedBrandLogo(pdfDoc),
  ]);

  const deepTeal = rgb(7 / 255, 34 / 255, 43 / 255);
  const brandTeal = rgb(10 / 255, 108 / 255, 122 / 255);
  const emerald = rgb(21 / 255, 128 / 255, 61 / 255);
  const gold = rgb(245 / 255, 184 / 255, 65 / 255);
  const ink = rgb(15 / 255, 23 / 255, 42 / 255);
  const muted = rgb(100 / 255, 116 / 255, 139 / 255);
  const softBg = rgb(243 / 255, 248 / 255, 248 / 255);
  const borderCol = rgb(205 / 255, 224 / 255, 227 / 255);
  const white = rgb(1, 1, 1);

  const margin = 44;
  const contentWidth = width - margin * 2;

  const totalPaid = Number(
    params.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0).toFixed(2)
  );
  const overallTotal = Number(
    (params.jobTotal > 0 ? params.jobTotal : totalPaid).toFixed(2)
  );
  const balanceDue = Math.max(0, Number((overallTotal - totalPaid).toFixed(2)));
  const isFullyPaid = balanceDue <= 0.01;

  // Header band + Logo
  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: gold });
  page.drawRectangle({
    x: 0,
    y: height - 124,
    width,
    height: 118,
    color: deepTeal,
  });

  let supplierTextX = margin;
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin,
      y: height - 96,
      width: 58,
      height: 58,
    });
    supplierTextX = margin + 68;
  }

  page.drawText(SUPPLIER.legalName, {
    x: supplierTextX,
    y: height - 42,
    size: 15,
    font: fontBold,
    color: white,
  });
  page.drawText(`${SUPPLIER.abn}  |  ${SUPPLIER.gstStatus}`, {
    x: supplierTextX,
    y: height - 59,
    size: 9,
    font: fontBold,
    color: gold,
  });
  page.drawText(SUPPLIER.address, {
    x: supplierTextX,
    y: height - 74,
    size: 8.4,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });
  page.drawText(`Phone: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}`, {
    x: supplierTextX,
    y: height - 89,
    size: 8.2,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });

  drawRightAlignedText(page, "FINAL TAX INVOICE", width - margin, height - 45, 16, fontBold, gold);
  page.drawRectangle({
    x: width - margin - 92,
    y: height - 76,
    width: 92,
    height: 21,
    color: isFullyPaid ? emerald : brandTeal,
  });
  page.drawText(isFullyPaid ? "PAID IN FULL" : "STATEMENT", {
    x: width - margin - (isFullyPaid ? 80 : 78),
    y: height - 69,
    size: 9,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(
    page,
    `Issued: ${formatAuDate(params.issuedAt)}`,
    width - margin,
    height - 94,
    8.2,
    fontRegular,
    rgb(186 / 255, 230 / 255, 253 / 255)
  );

  // Sandbox Test Mode notice (automatically removed when SQUARE_ENVIRONMENT=production)
  drawSandboxPdfBannerIfNeeded(page, margin, height - 135, contentWidth, fontBold);

  // Two-column Buyer & Job Metadata Cards
  const boxTop = height - 138;
  const boxH = 92;
  const colW = (contentWidth - 14) / 2;

  page.drawRectangle({
    x: margin,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText("BUYER / BILLED TO", { x: margin + 12, y: boxTop - 16, size: 8, font: fontBold, color: brandTeal });
  page.drawText(sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36), {
    x: margin + 12,
    y: boxTop - 31,
    size: 10.8,
    font: fontBold,
    color: ink,
  });
  let by = boxTop - 45;
  if (params.customerEmail) {
    page.drawText(sanitizePdfText(params.customerEmail).slice(0, 40), { x: margin + 12, y: by, size: 8.3, font: fontRegular, color: muted });
    by -= 12;
  }
  if (params.customerPhone) {
    page.drawText(`Phone: ${sanitizePdfText(params.customerPhone).slice(0, 28)}`, { x: margin + 12, y: by, size: 8.3, font: fontRegular, color: muted });
    by -= 12;
  }
  page.drawText(sanitizePdfText(params.serviceAddress).slice(0, 42), { x: margin + 12, y: by, size: 8.1, font: fontRegular, color: ink });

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
  page.drawText("FINAL INVOICE DETAILS", { x: rightX + 12, y: boxTop - 16, size: 8, font: fontBold, color: brandTeal });
  const metaRows: [string, string][] = [
    ["Invoice #", sanitizePdfText(params.invoiceNumber).slice(0, 24)],
    ["Job Serial", sanitizePdfText(params.jobId).slice(0, 24)],
    ["Lead Ref", sanitizePdfText(params.leadId || "—").slice(0, 24)],
    ["Service Date", formatAuDate(params.scheduledDate || params.issuedAt)],
    ["Currency", "AUD (incl. 10% GST)"],
  ];
  metaRows.forEach(([lbl, val], idx) => {
    const ry = boxTop - 31 - idx * 12.5;
    page.drawText(lbl, { x: rightX + 12, y: ry, size: 8.1, font: fontRegular, color: muted });
    page.drawText(val, { x: rightX + 90, y: ry, size: 8.1, font: fontBold, color: ink });
  });

  // Section 1: Itemized Service & Scope Table
  const scope = parseQuoteScopeDetails(params.notes);
  const lineItems = buildItemizedQuoteRows({
    serviceTitle: params.serviceType,
    serviceAddress: params.serviceAddress,
    totalInclGst: overallTotal,
    scope,
  });

  const tableTop = boxTop - boxH - 16;
  page.drawRectangle({ x: margin, y: tableTop - 22, width: contentWidth, height: 22, color: deepTeal });

  const colQtyRight = width - margin - 210;
  const colUnitRight = width - margin - 138;
  const colGstRight = width - margin - 76;
  const colTotalRight = width - margin - 10;
  const descMaxWidth = colQtyRight - (margin + 12) - 18;

  page.drawText("SERVICE & ITEMIZED SCOPE", { x: margin + 12, y: tableTop - 14, size: 8, font: fontBold, color: white });
  drawRightAlignedText(page, "QTY", colQtyRight, tableTop - 14, 8, fontBold, white);
  drawRightAlignedText(page, "EX. GST", colUnitRight, tableTop - 14, 8, fontBold, white);
  drawRightAlignedText(page, "GST (10%)", colGstRight, tableTop - 14, 8, fontBold, white);
  drawRightAlignedText(page, "TOTAL (AUD)", colTotalRight, tableTop - 14, 8, fontBold, white);

  let cursorY = tableTop - 22;
  const isCompactFinalTable = lineItems.length >= 4;
  const visibleFinalItems = lineItems.slice(0, 9);
  for (const item of visibleFinalItems) {
    const subLines = item.subtitle
      ? wrapPdfText(item.subtitle, fontRegular, isCompactFinalTable ? 7.2 : 7.8, descMaxWidth).slice(
          0,
          isCompactFinalTable ? 1 : 2
        )
      : [];
    const rowH = isCompactFinalTable
      ? Math.max(19, subLines.length > 0 ? 27 : 19)
      : Math.max(32, 22 + subLines.length * 10);
    const rowBottom = cursorY - rowH;
    page.drawRectangle({ x: margin, y: rowBottom, width: contentWidth, height: rowH, color: white, borderColor: borderCol, borderWidth: 1 });
    page.drawText(sanitizePdfText(item.title).slice(0, 50), {
      x: margin + 12,
      y: subLines.length > 0 ? cursorY - (isCompactFinalTable ? 10.5 : 13) : rowBottom + rowH / 2 - 3,
      size: isCompactFinalTable ? 8.4 : 9.2,
      font: fontBold,
      color: ink,
    });
    subLines.forEach((sl, idx) => {
      page.drawText(sl, {
        x: margin + 12,
        y: cursorY - (isCompactFinalTable ? 20 : 24) - idx * 10,
        size: isCompactFinalTable ? 7.2 : 7.8,
        font: fontRegular,
        color: muted,
      });
    });
    const midY = rowBottom + rowH / 2 - 3;
    const numSize = isCompactFinalTable ? 8.2 : 8.8;
    drawRightAlignedText(page, item.qty, colQtyRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.unitExGst), colUnitRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.gst), colGstRight, midY, numSize, fontRegular, ink);
    drawRightAlignedText(page, formatAuCurrency(item.totalInclGst), colTotalRight, midY, isCompactFinalTable ? 8.6 : 9.2, fontBold, ink);
    cursorY = rowBottom;
  }

  // Full Structured Scope & Access Breakdown Card on Final Job Tax Invoice PDF
  cursorY = drawScopeBreakdownCard(
    page,
    scope,
    margin,
    cursorY,
    contentWidth,
    fontRegular,
    fontBold,
    { omitItems: scope.items.length > 0 && lineItems.length >= scope.items.length }
  );

  // Section 2: Payment Breakdown (Advance Deposit + Balance Payments)
  const payHeaderTop = cursorY - 14;
  page.drawRectangle({ x: margin, y: payHeaderTop - 20, width: contentWidth, height: 20, color: brandTeal });
  page.drawText("PAYMENT BREAKDOWN (ADVANCE DEPOSIT & BALANCE)", {
    x: margin + 12,
    y: payHeaderTop - 13,
    size: 8,
    font: fontBold,
    color: white,
  });
  drawRightAlignedText(page, "AMOUNT PAID", colTotalRight, payHeaderTop - 13, 8, fontBold, white);

  let payY = payHeaderTop - 20;
  const visiblePayments = params.payments.slice(0, 6);
  if (visiblePayments.length === 0) {
    const rH = 24;
    page.drawRectangle({ x: margin, y: payY - rH, width: contentWidth, height: rH, color: softBg, borderColor: borderCol, borderWidth: 1 });
    page.drawText("No payment entries recorded yet.", { x: margin + 12, y: payY - 15, size: 8.2, font: fontRegular, color: muted });
    payY -= rH;
  } else {
    for (const p of visiblePayments) {
      const rH = 24;
      const kindTxt =
        p.kind === "DEPOSIT"
          ? "Advance Booking Deposit"
          : p.kind === "BALANCE"
            ? "Final Balance Payment"
            : p.kind === "ADJUSTMENT"
              ? "Payment Adjustment"
              : "Service Payment";
      const methodTxt =
        p.method === "CASH_TO_CLEANER" || p.method === "HAND_CASH"
          ? "Hand Cash (to Cleaner)"
          : p.method === "CASH_TO_COMPANY"
            ? "Cash (to Company)"
            : "Square Online / QR";
      const refPart = p.reference ? ` • Ref: ${sanitizePdfText(p.reference).slice(0, 20)}` : "";
      const labelLine = `${kindTxt} — ${methodTxt} (${formatAuDate(p.paidAt)})${refPart}`;

      page.drawRectangle({ x: margin, y: payY - rH, width: contentWidth, height: rH, color: white, borderColor: borderCol, borderWidth: 0.8 });
      page.drawText(sanitizePdfText(labelLine).slice(0, 74), {
        x: margin + 12,
        y: payY - 15,
        size: 8.2,
        font: fontRegular,
        color: ink,
      });
      drawRightAlignedText(page, formatAuCurrency(p.amount), colTotalRight, payY - 15, 8.8, fontBold, emerald);
      payY -= rH;
    }
  }

  // Totals Summary Box
  const totalsTop = payY - 14;
  const totalsWidth = 250;
  const totalsX = width - margin - totalsWidth;
  const subtotalExGst = Number((overallTotal / 1.1).toFixed(2));
  const gstPortion = Number((overallTotal - subtotalExGst).toFixed(2));

  page.drawText("Overall Subtotal (ex. GST)", { x: totalsX, y: totalsTop - 10, size: 8.8, font: fontRegular, color: muted });
  drawRightAlignedText(page, formatAuCurrency(subtotalExGst), colTotalRight, totalsTop - 10, 8.8, fontRegular, ink);

  page.drawText("GST (10% — Taxable Supply)", { x: totalsX, y: totalsTop - 25, size: 8.8, font: fontRegular, color: muted });
  drawRightAlignedText(page, `+ ${formatAuCurrency(gstPortion)}`, colTotalRight, totalsTop - 25, 8.8, fontRegular, ink);

  page.drawText("Overall Job Total (incl. GST)", { x: totalsX, y: totalsTop - 41, size: 9, font: fontBold, color: ink });
  drawRightAlignedText(page, formatAuCurrency(overallTotal), colTotalRight, totalsTop - 41, 9.4, fontBold, ink);

  page.drawRectangle({ x: totalsX - 10, y: totalsTop - 75, width: totalsWidth + 10, height: 26, color: emerald });
  page.drawText("TOTAL PAID (ADVANCE + BALANCE)", { x: totalsX, y: totalsTop - 65, size: 8.5, font: fontBold, color: white });
  drawRightAlignedText(page, formatAuCurrency(totalPaid), colTotalRight, totalsTop - 65, 10.5, fontBold, white);

  page.drawText("Remaining Balance Due", { x: totalsX, y: totalsTop - 90, size: 8.6, font: fontBold, color: muted });
  drawRightAlignedText(page, formatAuCurrency(balanceDue), colTotalRight, totalsTop - 90, 9, fontBold, isFullyPaid ? emerald : ink);

  // Explicit ATO GST Declaration on Left
  page.drawText("ATO FINAL TAX INVOICE DECLARATION", { x: margin, y: totalsTop - 10, size: 8, font: fontBold, color: brandTeal });
  const atoLines = wrapPdfText(
    "All amounts are in Australian Dollars (AUD). Overall total includes 10% Goods and Services Tax (GST) under A New Tax System (GST) Act 1999 (Cth). This final tax invoice summarises all advance deposit and balance payments received for your completed cleaning service.",
    fontRegular,
    8,
    totalsX - margin - 24
  );
  atoLines.forEach((line, idx) => {
    page.drawText(line, { x: margin, y: totalsTop - 23 - idx * 11, size: 8, font: fontRegular, color: muted });
  });

  // Footer
  page.drawLine({ start: { x: margin, y: 62 }, end: { x: width - margin, y: 62 }, thickness: 0.75, color: borderCol });
  page.drawText(
    `${SUPPLIER.displayName}  |  ${SUPPLIER.abn}  |  ${SUPPLIER.shortAddress}  |  ${SUPPLIER.phone}  |  Page 1 of 2 (Terms on Page 2)`,
    { x: margin, y: 44, size: 7.8, font: fontRegular, color: muted }
  );

  appendTermsAndConditionsPage(pdfDoc, fontRegular, fontBold, logoImage, "Final Tax Invoice", params.invoiceNumber);

  return pdfDoc.save();
}

export async function buildFinalJobInvoiceAttachment(
  params: Parameters<typeof generateFinalJobSummaryInvoicePdf>[0]
): Promise<{ filename: string; contentType: string; base64: string }[] | undefined> {
  try {
    const pdfBytes = await generateFinalJobSummaryInvoicePdf(params);
    const safeNum = params.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "");
    return [
      {
        filename: `Squeaky-Kleaners-Final-Tax-Invoice-${safeNum || params.jobId}.pdf`,
        contentType: "application/pdf",
        base64: Buffer.from(pdfBytes).toString("base64"),
      },
    ];
  } catch {
    return undefined;
  }
}
