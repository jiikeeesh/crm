import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

function sanitizePdfText(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\x20-\x7E]/g, "-")
    .trim();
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
    heading: "1. Quotes, Pricing & Scope of Work",
    body: "All quotes are prepared in Australian Dollars (AUD) inclusive of 10% GST based on the property size, condition, and service details provided by the client. If actual site conditions differ materially (including extra rooms, excessive build-up, or additional services requested on site), any price adjustment will be discussed and agreed before extra work proceeds.",
  },
  {
    heading: "2. Booking Confirmation & Advance Deposit",
    body: "To confirm and reserve a booking slot, an advance booking deposit of A$100.00 + 10% GST (A$110.00 AUD total) is required unless otherwise approved in writing. The advance deposit is deducted in full from the final job total.",
  },
  {
    heading: "3. Balance Payment Terms",
    body: "The remaining balance is due immediately upon completion of the cleaning service via our secure Square payment link/QR code, card, or approved transfer. Official tax invoices and payment receipts are issued electronically.",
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
    body: "For eligible End of Lease and residential cleaning services, Squeaky Kleaners provides a 72-hour rectification guarantee covering items within the agreed scope. Any concerns must be reported within 72 hours of completion with photos or the property manager's inspection checklist so we can arrange a prompt re-clean at no extra charge.",
  },
  {
    heading: "7. Liability & Pre-Existing Conditions",
    body: "While every care is taken, Squeaky Kleaners is not liable for pre-existing wear, permanent staining, discolouration, unsealed surfaces, faulty fixtures, or undisclosed fragile items. Any alleged service damage must be reported in writing within 24 hours of job completion.",
  },
  {
    heading: "8. Privacy & Governing Law",
    body: "Customer personal details and before/after service photos are used strictly for service delivery, quality assurance, and invoicing. These Terms & Conditions are governed by the laws of New South Wales, Australia. By approving a quote or paying an invoice, the client agrees to these Terms & Conditions.",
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
  const margin = 46;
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
    y: height - 88,
    width,
    height: 82,
    color: deepTeal,
  });

  page.drawText("SQUEAKY KLEANERS PTY LTD — TERMS & CONDITIONS", {
    x: margin,
    y: height - 42,
    size: 13.5,
    font: fontBold,
    color: gold,
  });
  page.drawText(
    `ABN 69 671 705 552  |  ${sanitizePdfText(docLabel)} Ref: ${sanitizePdfText(refId)}  |  Page 2 of 2`,
    {
      x: margin,
      y: height - 62,
      size: 8.8,
      font: fontRegular,
      color: white,
    }
  );

  let y = height - 116;
  for (const sec of CUSTOMER_TERMS_SECTIONS) {
    page.drawText(sec.heading, {
      x: margin,
      y,
      size: 9.8,
      font: fontBold,
      color: brandTeal,
    });
    y -= 14;

    const lines = wrapPdfText(sec.body, fontRegular, 8.8, maxWidth);
    for (const line of lines) {
      page.drawText(line, {
        x: margin,
        y,
        size: 8.8,
        font: fontRegular,
        color: ink,
      });
      y -= 12.2;
    }
    y -= 10;
  }

  // Footer
  page.drawLine({
    start: { x: margin, y: 68 },
    end: { x: width - margin, y: 68 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    "Squeaky Kleaners Pty Ltd (ABN 69 671 705 552)  |  200A Marion St, Bankstown NSW  |  info@squeakykleaners.com.au  |  02 9070 3139",
    {
      x: margin,
      y: 48,
      size: 8,
      font: fontRegular,
      color: muted,
    }
  );
}

/**
 * Generates a clean, official Squeaky Kleaners Quote Invoice PDF using pdf-lib.
 * Works natively in both Node.js and Cloudflare Workers.
 */
export async function generateLeadQuoteInvoicePdf(params: {
  leadId: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  serviceType: string;
  serviceAddress: string;
  preferredDate?: string | null;
  totalAmount: number;
  issuedAt: string;
  approvalUrl: string;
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

  const margin = 46;

  // Top gold accent strip
  page.drawRectangle({
    x: 0,
    y: height - 6,
    width,
    height: 6,
    color: gold,
  });

  // Header band (deep midnight teal)
  page.drawRectangle({
    x: 0,
    y: height - 116,
    width,
    height: 110,
    color: deepTeal,
  });

  page.drawText("SQUEAKY KLEANERS", {
    x: margin,
    y: height - 52,
    size: 20,
    font: fontBold,
    color: white,
  });
  page.drawText("Greater Sydney, Australia  |  sales@squeakykleaners.com.au  |  02 9070 3139", {
    x: margin,
    y: height - 74,
    size: 9,
    font: fontRegular,
    color: rgb(186 / 255, 218 / 255, 224 / 255),
  });

  page.drawText("CLEANING QUOTE", {
    x: width - margin - 150,
    y: height - 52,
    size: 16,
    font: fontBold,
    color: gold,
  });
  page.drawText(`Ref: ${sanitizePdfText(params.leadId)}`, {
    x: width - margin - 140,
    y: height - 72,
    size: 9.5,
    font: fontRegular,
    color: white,
  });
  const issuedDate = params.issuedAt.slice(0, 10);
  page.drawText(`Date: ${issuedDate}`, {
    x: width - margin - 140,
    y: height - 88,
    size: 9.5,
    font: fontRegular,
    color: rgb(186 / 255, 218 / 255, 224 / 255),
  });

  // Customer & Service Details Box
  let y = height - 150;
  page.drawRectangle({
    x: margin,
    y: y - 92,
    width: width - margin * 2,
    height: 102,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });

  page.drawText("PREPARED FOR", {
    x: margin + 16,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(sanitizePdfText(params.customerName || "Valued Customer"), {
    x: margin + 16,
    y: y - 28,
    size: 13,
    font: fontBold,
    color: ink,
  });
  if (params.customerEmail) {
    page.drawText(`Email: ${sanitizePdfText(params.customerEmail)}`, {
      x: margin + 16,
      y: y - 46,
      size: 9.5,
      font: fontRegular,
      color: muted,
    });
  }
  if (params.customerPhone) {
    page.drawText(`Phone: ${sanitizePdfText(params.customerPhone)}`, {
      x: margin + 16,
      y: y - 62,
      size: 9.5,
      font: fontRegular,
      color: muted,
    });
  }

  const rightColX = width / 2 + 12;
  page.drawText("PROPERTY & SCHEDULE", {
    x: rightColX,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.serviceAddress || "Address TBC").slice(0, 44),
    {
      x: rightColX,
      y: y - 28,
      size: 10,
      font: fontBold,
      color: ink,
    }
  );
  page.drawText(
    `Preferred Date: ${sanitizePdfText(params.preferredDate || "To be confirmed")}`,
    {
      x: rightColX,
      y: y - 46,
      size: 9.5,
      font: fontRegular,
      color: muted,
    }
  );
  page.drawText("Booking Deposit: A$110.00 ($100 + 10% GST)", {
    x: rightColX,
    y: y - 62,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });

  // Itemized Table Header
  y -= 130;
  page.drawRectangle({
    x: margin,
    y: y - 24,
    width: width - margin * 2,
    height: 28,
    color: deepTeal,
  });
  page.drawText("SERVICE DESCRIPTION", {
    x: margin + 14,
    y: y - 14,
    size: 9,
    font: fontBold,
    color: white,
  });
  page.drawText("QTY", {
    x: width - margin - 145,
    y: y - 14,
    size: 9,
    font: fontBold,
    color: white,
  });
  page.drawText("AMOUNT (AUD)", {
    x: width - margin - 92,
    y: y - 14,
    size: 9,
    font: fontBold,
    color: white,
  });

  // Item Row
  const rowY = y - 78;
  page.drawRectangle({
    x: margin,
    y: rowY,
    width: width - margin * 2,
    height: 54,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizePdfText(params.serviceType || "Cleaning Service"), {
    x: margin + 14,
    y: rowY + 32,
    size: 11,
    font: fontBold,
    color: ink,
  });
  page.drawText(
    `Property: ${sanitizePdfText(params.serviceAddress || "Greater Sydney").slice(0, 62)}`,
    {
      x: margin + 14,
      y: rowY + 14,
      size: 9,
      font: fontRegular,
      color: muted,
    }
  );
  page.drawText("1", {
    x: width - margin - 138,
    y: rowY + 26,
    size: 10.5,
    font: fontRegular,
    color: ink,
  });
  page.drawText(`A$${params.totalAmount.toFixed(2)}`, {
    x: width - margin - 92,
    y: rowY + 26,
    size: 11,
    font: fontBold,
    color: ink,
  });

  // Totals Summary Box
  const totalsTop = rowY - 22;
  const totalsWidth = 235;
  const totalsX = width - margin - totalsWidth;

  const subtotalExGst = Number((params.totalAmount / 1.1).toFixed(2));
  const gstPortion = Number((params.totalAmount - subtotalExGst).toFixed(2));

  page.drawText("Service Price (ex. GST)", {
    x: totalsX,
    y: totalsTop - 10,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });
  page.drawText(`A$${subtotalExGst.toFixed(2)}`, {
    x: width - margin - 72,
    y: totalsTop - 10,
    size: 9.5,
    font: fontRegular,
    color: ink,
  });

  page.drawText("GST (10%)", {
    x: totalsX,
    y: totalsTop - 28,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });
  page.drawText(`+ A$${gstPortion.toFixed(2)}`, {
    x: width - margin - 78,
    y: totalsTop - 28,
    size: 9.5,
    font: fontRegular,
    color: ink,
  });

  // Highlighted Total Bar
  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 68,
    width: totalsWidth + 10,
    height: 30,
    color: brandTeal,
  });
  page.drawText("FINAL TOTAL (incl. GST)", {
    x: totalsX,
    y: totalsTop - 57,
    size: 10,
    font: fontBold,
    color: white,
  });
  page.drawText(`A$${params.totalAmount.toFixed(2)}`, {
    x: width - margin - 78,
    y: totalsTop - 57,
    size: 12,
    font: fontBold,
    color: white,
  });

  // Advance Deposit Clause & Next Steps Callout Box
  const nextY = totalsTop - 168;
  page.drawRectangle({
    x: margin,
    y: nextY,
    width: width - margin * 2,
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
  page.drawText("ADVANCE BOOKING DEPOSIT CLAUSE ($100.00 + 10% GST = A$110.00 AUD)", {
    x: margin + 14,
    y: nextY + 65,
    size: 9.5,
    font: fontBold,
    color: deepTeal,
  });
  page.drawText(
    "To confirm your booking, an advance deposit of A$100.00 + 10% GST (A$10.00) = A$110.00 AUD is required.",
    {
      x: margin + 14,
      y: nextY + 47,
      size: 8.8,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "This deposit is deducted from your final balance. Click 'Proceed Further' in your email to proceed.",
    {
      x: margin + 14,
      y: nextY + 31,
      size: 8.8,
      font: fontRegular,
      color: ink,
    }
  );
  page.drawText(
    "Once clicked, our system will automatically email your secure 30-minute Square payment link & QR code.",
    {
      x: margin + 14,
      y: nextY + 15,
      size: 8.8,
      font: fontRegular,
      color: muted,
    }
  );

  // Footer
  page.drawLine({
    start: { x: margin, y: 68 },
    end: { x: width - margin, y: 68 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    "Squeaky Kleaners Pty Ltd  |  Greater Sydney, Australia  |  sales@squeakykleaners.com.au  |  02 9070 3139  |  Page 1 of 2 (Terms on Page 2)",
    {
      x: margin,
      y: 48,
      size: 8,
      font: fontRegular,
      color: muted,
    }
  );

  appendTermsAndConditionsPage(
    pdfDoc,
    fontRegular,
    fontBold,
    "Quote",
    params.leadId
  );

  return pdfDoc.save();
}

/**
 * Generates an official Squeaky Kleaners PAID Tax Invoice / Payment Receipt PDF
 * to attach to customer payment confirmation emails.
 */
export async function generatePaymentInvoicePdf(params: {
  invoiceNumber: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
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

  const margin = 46;

  // Top gold accent strip
  page.drawRectangle({
    x: 0,
    y: height - 6,
    width,
    height: 6,
    color: gold,
  });

  // Header band
  page.drawRectangle({
    x: 0,
    y: height - 118,
    width,
    height: 112,
    color: deepTeal,
  });

  page.drawText("SQUEAKY KLEANERS PTY LTD", {
    x: margin,
    y: height - 46,
    size: 16,
    font: fontBold,
    color: white,
  });
  page.drawText("Greater Sydney, NSW, Australia  |  02 9070 3139", {
    x: margin,
    y: height - 66,
    size: 9.5,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });
  page.drawText("sales@squeakykleaners.com.au  |  squeakykleaners.com.au", {
    x: margin,
    y: height - 82,
    size: 9.5,
    font: fontRegular,
    color: rgb(186 / 255, 230 / 255, 253 / 255),
  });

  // Right-side title & PAID badge
  page.drawText("TAX INVOICE", {
    x: width - margin - 132,
    y: height - 48,
    size: 18,
    font: fontBold,
    color: gold,
  });
  page.drawRectangle({
    x: width - margin - 72,
    y: height - 76,
    width: 72,
    height: 20,
    color: emerald,
  });
  page.drawText("PAID", {
    x: width - margin - 50,
    y: height - 70,
    size: 10,
    font: fontBold,
    color: white,
  });

  const paidDateStr = (() => {
    const d = new Date(params.paidAt);
    return Number.isNaN(d.getTime())
      ? params.paidAt.slice(0, 10)
      : d.toLocaleDateString("en-AU", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "Australia/Sydney",
        });
  })();

  const kindLabel =
    params.paymentKind === "DEPOSIT"
      ? "Advance Booking Deposit ($100 + 10% GST)"
      : params.paymentKind === "BALANCE"
        ? "Final Service Balance Payment"
        : "Cleaning Service Payment";

  const methodLabel =
    params.paymentMethod === "CASH_TO_CLEANER" ||
    params.paymentMethod === "HAND_CASH"
      ? "Cash (Paid to Cleaner)"
      : params.paymentMethod === "CASH_TO_COMPANY"
        ? "Cash (Paid to Company)"
        : "Square Online Payment";

  // Metadata + Bill To two-column cards
  const boxTop = height - 142;
  const boxH = 104;
  const colW = (width - margin * 2 - 14) / 2;

  // Left: Bill To
  page.drawRectangle({
    x: margin,
    y: boxTop - boxH,
    width: colW,
    height: boxH,
    color: softBg,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText("BILLED TO", {
    x: margin + 12,
    y: boxTop - 20,
    size: 8.5,
    font: fontBold,
    color: brandTeal,
  });
  page.drawText(
    sanitizePdfText(params.customerName || "Valued Customer").slice(0, 36),
    {
      x: margin + 12,
      y: boxTop - 38,
      size: 11,
      font: fontBold,
      color: ink,
    }
  );
  if (params.customerEmail) {
    page.drawText(sanitizePdfText(params.customerEmail).slice(0, 42), {
      x: margin + 12,
      y: boxTop - 54,
      size: 9,
      font: fontRegular,
      color: muted,
    });
  }
  if (params.customerPhone) {
    page.drawText(sanitizePdfText(params.customerPhone).slice(0, 32), {
      x: margin + 12,
      y: boxTop - 68,
      size: 9,
      font: fontRegular,
      color: muted,
    });
  }
  if (params.serviceAddress) {
    page.drawText(sanitizePdfText(params.serviceAddress).slice(0, 44), {
      x: margin + 12,
      y: boxTop - 84,
      size: 8.5,
      font: fontRegular,
      color: ink,
    });
  }

  // Right: Invoice Details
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
  page.drawText("INVOICE DETAILS", {
    x: rightX + 12,
    y: boxTop - 20,
    size: 8.5,
    font: fontBold,
    color: brandTeal,
  });

  const metaRows: [string, string][] = [
    ["Invoice #", sanitizePdfText(params.invoiceNumber).slice(0, 24)],
    ["Date Paid", paidDateStr],
    [
      "Booking Ref",
      sanitizePdfText(params.jobId || params.leadId || params.invoiceNumber).slice(
        0,
        24
      ),
    ],
    ["Method", sanitizePdfText(methodLabel).slice(0, 26)],
    [
      "Receipt Ref",
      sanitizePdfText(params.reference || params.invoiceNumber).slice(0, 24),
    ],
  ];

  metaRows.forEach(([label, val], idx) => {
    const ry = boxTop - 36 - idx * 14;
    page.drawText(label, {
      x: rightX + 12,
      y: ry,
      size: 8.5,
      font: fontRegular,
      color: muted,
    });
    page.drawText(val, {
      x: rightX + 86,
      y: ry,
      size: 8.5,
      font: fontBold,
      color: ink,
    });
  });

  // Table Header
  const y = boxTop - boxH - 28;
  page.drawRectangle({
    x: margin,
    y: y - 24,
    width: width - margin * 2,
    height: 24,
    color: deepTeal,
  });
  page.drawText("DESCRIPTION", {
    x: margin + 14,
    y: y - 16,
    size: 9,
    font: fontBold,
    color: white,
  });
  page.drawText("QTY", {
    x: width - margin - 142,
    y: y - 16,
    size: 9,
    font: fontBold,
    color: white,
  });
  page.drawText("AMOUNT (AUD)", {
    x: width - margin - 94,
    y: y - 16,
    size: 9,
    font: fontBold,
    color: white,
  });

  // Item Row
  const rowY = y - 82;
  page.drawRectangle({
    x: margin,
    y: rowY,
    width: width - margin * 2,
    height: 58,
    color: white,
    borderColor: borderCol,
    borderWidth: 1,
  });
  page.drawText(sanitizePdfText(kindLabel).slice(0, 54), {
    x: margin + 14,
    y: rowY + 36,
    size: 11,
    font: fontBold,
    color: ink,
  });
  page.drawText(
    sanitizePdfText(
      [params.serviceType || "Cleaning Service", params.serviceAddress]
        .filter(Boolean)
        .join(" — ")
    ).slice(0, 68),
    {
      x: margin + 14,
      y: rowY + 18,
      size: 9,
      font: fontRegular,
      color: muted,
    }
  );
  page.drawText("1", {
    x: width - margin - 138,
    y: rowY + 28,
    size: 10.5,
    font: fontRegular,
    color: ink,
  });
  page.drawText(`A$${params.amountPaid.toFixed(2)}`, {
    x: width - margin - 92,
    y: rowY + 28,
    size: 11,
    font: fontBold,
    color: ink,
  });

  // Totals Summary Box
  const totalsTop = rowY - 22;
  const totalsWidth = 245;
  const totalsX = width - margin - totalsWidth;

  const subtotalExGst = Number((params.amountPaid / 1.1).toFixed(2));
  const gstPortion = Number((params.amountPaid - subtotalExGst).toFixed(2));

  page.drawText("Service Price (ex. GST)", {
    x: totalsX,
    y: totalsTop - 10,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });
  page.drawText(`A$${subtotalExGst.toFixed(2)}`, {
    x: width - margin - 74,
    y: totalsTop - 10,
    size: 9.5,
    font: fontRegular,
    color: ink,
  });

  page.drawText("GST (10%)", {
    x: totalsX,
    y: totalsTop - 28,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });
  page.drawText(`+ A$${gstPortion.toFixed(2)}`, {
    x: width - margin - 80,
    y: totalsTop - 28,
    size: 9.5,
    font: fontRegular,
    color: ink,
  });

  // Highlighted Paid Total Bar
  page.drawRectangle({
    x: totalsX - 10,
    y: totalsTop - 68,
    width: totalsWidth + 10,
    height: 30,
    color: emerald,
  });
  page.drawText("FINAL PAID (incl. GST)", {
    x: totalsX,
    y: totalsTop - 57,
    size: 10,
    font: fontBold,
    color: white,
  });
  page.drawText(`A$${params.amountPaid.toFixed(2)}`, {
    x: width - margin - 78,
    y: totalsTop - 57,
    size: 12,
    font: fontBold,
    color: white,
  });

  // Paid Confirmation Callout Box
  const noteY = totalsTop - 150;
  page.drawRectangle({
    x: margin,
    y: noteY,
    width: width - margin * 2,
    height: 64,
    color: emeraldBg,
    borderColor: emeraldBorder,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin,
    y: noteY,
    width: 4,
    height: 64,
    color: emerald,
  });
  page.drawText("PAYMENT RECEIVED — THANK YOU FOR CHOOSING SQUEAKY KLEANERS", {
    x: margin + 14,
    y: noteY + 42,
    size: 9.5,
    font: fontBold,
    color: emerald,
  });
  page.drawText(
    params.paymentKind === "DEPOSIT"
      ? "Your advance deposit has been received and your booking is confirmed. This deposit is deducted from your final balance."
      : "Your payment has been received in full. Please retain this official PDF tax invoice for your records.",
    {
      x: margin + 14,
      y: noteY + 24,
      size: 8.8,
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
      `Total Quoted Job Value: A$${params.jobTotal.toFixed(2)} AUD  |  Estimated Remaining Balance on Completion: A$${estRemaining.toFixed(2)} AUD`,
      {
        x: margin + 14,
        y: noteY + 10,
        size: 8.5,
        font: fontBold,
        color: muted,
      }
    );
  }

  // Footer
  page.drawLine({
    start: { x: margin, y: 68 },
    end: { x: width - margin, y: 68 },
    thickness: 0.75,
    color: borderCol,
  });
  page.drawText(
    "Squeaky Kleaners Pty Ltd  |  Greater Sydney, Australia  |  sales@squeakykleaners.com.au  |  02 9070 3139  |  Page 1 of 2 (Terms on Page 2)",
    {
      x: margin,
      y: 48,
      size: 8,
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
