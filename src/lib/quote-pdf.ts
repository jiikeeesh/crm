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
  cleanDisplayExtraNote,
  cleanDisplayTiming,
  parseQuoteScopeDetails,
} from "@/lib/quote-scope";
import {
  isSquareSandboxMode,
  SQUARE_SANDBOX_PDF_NOTICE,
} from "@/lib/square-mode";
import { resolveServiceTerms } from "@/lib/service-terms";

const SUPPLIER = {
  brandName: "Squeaky Kleaners",
  legalName: "SQUEAKY KLEANERS PTY LTD",
  state: "New South Wales",
  country: "Australia",
  abn: "ABN 69671705552",
  abnFormatted: "ABN 69 671 705 552",
  email: "info@squeakykleaners.com.au",
  salesEmail: "sales@squeakykleaners.com.au",
  phone: "02 9070 3139",
  address: "200A Marion St, Bankstown NSW 2200, Australia",
  website: "squeakykleaners.com.au",
};

const CUSTOMER_TERMS_SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "1. Australian Consumer Law (ACL) & Statutory Guarantees",
    body: "Our services come with statutory consumer guarantees that cannot be excluded under the Australian Consumer Law (Schedule 2, Competition and Consumer Act 2010 (Cth)). Services will be rendered with due care and skill and within a reasonable time.",
  },
  {
    heading: "2. GST & Tax Invoice Compliance (A New Tax System (GST) Act 1999)",
    body: "Squeaky Kleaners Pty Ltd (ABN 69 671 705 552) is registered for Australian GST. All quoted and invoiced totals include 10% Goods and Services Tax (GST) as itemised on Page 1.",
  },
  {
    heading: "3. Booking Deposit, Variations & Scope",
    body: "A booking deposit of A$100.00 + 10% GST (A$110.00 AUD) secures your scheduled time slot and is deducted from your final balance. Quotes are based on customer-supplied property details. Walls spot clean ($60/hr + GST), wall washing ($25–$50/wall), and kitchen cabinets/bathroom heavy condition variations are assessed on-site prior to commencing extra work.",
  },
  {
    heading: "4. Property Access, Utilities & Cancellations",
    body: "Clients must provide safe site access, parking/entry instructions, and active electricity and running water. Rescheduling or cancellations require at least 24 hours' notice prior to the scheduled start time.",
  },
  {
    heading: "5. 72-Hour Service Satisfaction & Re-Clean Guarantee",
    body: "Any service quality concerns must be reported within 72 hours of completion (with inspection notes or photos where applicable) so Squeaky Kleaners can arrange a complimentary rectification visit for the booked scope.",
  },
  {
    heading: "6. Payment & Privacy (Privacy Act 1988 (Cth))",
    body: "Remaining balance is due upon completion via Square (card/Apple Pay/Google Pay), Bank Transfer, or Hand Cash. Customer records and service photos are handled in accordance with the Australian Privacy Principles and NSW law.",
  },
];

function sanitizePdfText(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u00D7/g, "x")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatNum(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toFixed(2);
}

function formatDollar(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? "-" : "";
  return `${sign}$${Math.abs(safe).toLocaleString("en-AU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatAuDate(isoOrDate?: string | null): string {
  if (!isoOrDate) {
    return new Date().toLocaleDateString("en-AU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Australia/Sydney",
    });
  }
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(isoOrDate);
  return d.toLocaleDateString("en-AU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + days);
    return fallback.toISOString();
  }
  d.setDate(d.getDate() + days);
  return d.toISOString();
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
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

function wrapPdfText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function embedBrandLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  try {
    const bytes = Buffer.from(BRAND_LOGO_PNG_BASE64, "base64");
    return await pdfDoc.embedPng(bytes);
  } catch {
    return null;
  }
}

interface StandardPdfRow {
  description: string;
  subtitle?: string;
  qty: number;
  rate: number; // unit ex-GST rate
  amount: number; // line ex-GST amount
}

interface StandardPdfPaymentDeduction {
  label: string;
  amount: number;
}

interface RenderStandardPdfOptions {
  docTitle: string; // "Tax Invoice" | "Quotation"
  docNumber: string; // e.g. "# INV-000040" or "# SK-L-..."
  serviceType?: string | null; // Used to attach the exact service-specific Terms & Conditions
  balanceLabel: string; // "Balance Due" | "Total Quote"
  balanceAmount: number;
  customerName: string;
  customerLines: string[];
  metaRows: [string, string][]; // e.g. [["Invoice Date :", "17/12/2026"], ["Terms :", "Custom"], ["Due Date :", "21/12/2026"]]
  rows: StandardPdfRow[];
  subTotalExGst: number;
  gstAmount: number;
  totalInclGst: number;
  paymentDeductions?: StandardPdfPaymentDeduction[];
  extraScopeLines?: string[];
  paymentInstructionsLines?: string[];
  scopeSummaryRows?: [string, string][];
  includeTermsPage?: boolean;
  forceSandbox?: boolean;
}

/**
 * Unified Squeaky Kleaners PDF layout matching the official clean white Zoho-style
 * Tax Invoice & Quotation format:
 * - Large kangaroo logo top-left + cyan supplier info
 * - Crisp "Tax Invoice" / "Quotation" title + cyan "# REF" + Balance Due top-right
 * - Clean Customer left + cyan-labelled Date / Terms / Due Date right
 * - Charcoal (#3c3c3c) 5-column table: # | Description | Qty | Rate | Amount
 * - Right-aligned Sub Total, GST (10%), Total, payment deductions, and light-grey Balance Due strip
 * - Standard GST, wall spot-clean / wall washing, kitchen/bathroom condition & payment notes
 */
async function renderSqueakyStandardPdf(
  opts: RenderStandardPdfOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const margin = 38;
  const contentWidth = width - margin * 2;

  const [fontRegular, fontBold, logoImage] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    embedBrandLogo(pdfDoc),
  ]);

  // Exact palette from reference template
  const ink = rgb(25 / 255, 25 / 255, 25 / 255);
  const bodyGray = rgb(62 / 255, 62 / 255, 62 / 255);
  const muted = rgb(105 / 255, 114 / 255, 125 / 255);
  const accentCyan = rgb(26 / 255, 167 / 255, 214 / 255); // #1aa7d6
  const tableHeaderBg = rgb(60 / 255, 60 / 255, 60 / 255); // #3c3c3c
  const balanceRowBg = rgb(243 / 255, 244 / 255, 246 / 255); // #f3f4f6
  const ruleLine = rgb(206 / 255, 212 / 255, 218 / 255);
  const white = rgb(1, 1, 1);

  let topOffset = 0;

  // Automatic Sandbox Test Mode strip (disappears automatically when Square is switched to Production)
  if (isSquareSandboxMode(opts.forceSandbox)) {
    page.drawRectangle({
      x: margin,
      y: height - 28,
      width: contentWidth,
      height: 16,
      color: rgb(254 / 255, 242 / 255, 242 / 255),
      borderColor: rgb(220 / 255, 38 / 255, 38 / 255),
      borderWidth: 0.8,
    });
    page.drawText(sanitizePdfText(SQUARE_SANDBOX_PDF_NOTICE), {
      x: margin + 8,
      y: height - 23.5,
      size: 7.2,
      font: fontBold,
      color: rgb(153 / 255, 27 / 255, 27 / 255),
    });
    topOffset = 20;
  }

  // --- TOP LEFT: Brand Logo + Supplier Info ---
  const logoSize = 112;
  const logoY = height - 42 - topOffset - logoSize;
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin + 8,
      y: logoY,
      width: logoSize,
      height: logoSize,
    });
  }

  let supY = logoY - 14;
  page.drawText(SUPPLIER.brandName, {
    x: margin,
    y: supY,
    size: 10.2,
    font: fontBold,
    color: ink,
  });
  supY -= 13;

  const supplierCyanLines = [
    SUPPLIER.state,
    SUPPLIER.country,
    SUPPLIER.abn,
    SUPPLIER.email,
  ];
  for (const line of supplierCyanLines) {
    page.drawText(line, {
      x: margin,
      y: supY,
      size: 9,
      font: fontRegular,
      color: accentCyan,
    });
    supY -= 12.5;
  }

  // --- TOP RIGHT: Title, # Number, Balance Due ---
  const rightEdge = width - margin;
  const titleY = height - 70 - topOffset;
  drawRightAlignedText(page, opts.docTitle, rightEdge, titleY, 27, fontRegular, ink);
  drawRightAlignedText(
    page,
    opts.docNumber,
    rightEdge,
    titleY - 22,
    10.2,
    fontBold,
    accentCyan
  );
  drawRightAlignedText(
    page,
    opts.balanceLabel,
    rightEdge,
    titleY - 50,
    8.6,
    fontBold,
    bodyGray
  );
  drawRightAlignedText(
    page,
    formatDollar(opts.balanceAmount),
    rightEdge,
    titleY - 66,
    12.5,
    fontBold,
    ink
  );

  // --- MIDDLE ROW: Customer (Left) + Meta Dates (Right) ---
  const metaTopY = supY - 22;
  let rightMetaY = metaTopY;
  const metaLabelRightX = rightEdge - 108;
  for (const [label, value] of opts.metaRows) {
    drawRightAlignedText(page, label, metaLabelRightX, rightMetaY, 9.2, fontRegular, accentCyan);
    drawRightAlignedText(page, value, rightEdge, rightMetaY, 9.2, fontRegular, bodyGray);
    rightMetaY -= 19;
  }

  // Customer block aligned near bottom of meta rows (matching reference screenshot)
  let custY = metaTopY - 12;
  page.drawText(sanitizePdfText(opts.customerName || "Valued Customer").slice(0, 44), {
    x: margin,
    y: custY,
    size: 9.8,
    font: fontBold,
    color: ink,
  });
  custY -= 12.5;
  for (const cl of opts.customerLines.slice(0, 3)) {
    const wrapped = wrapPdfText(cl, fontRegular, 8.3, 270).slice(0, 1);
    if (wrapped[0]) {
      page.drawText(wrapped[0], {
        x: margin,
        y: custY,
        size: 8.3,
        font: fontRegular,
        color: muted,
      });
      custY -= 11;
    }
  }

  // --- OPTIONAL STRUCTURED SERVICE & SCOPE SUMMARY BOX (matches Quote & Invoice Email 1:1) ---
  let afterMetaY = Math.min(rightMetaY, custY) - 8;
  const scopePairs = (opts.scopeSummaryRows || []).filter(
    ([, v]) => Boolean(v && v.trim())
  );
  if (scopePairs.length > 0) {
    const rowCount = Math.ceil(scopePairs.length / 2);
    const boxPadY = 8;
    const rowH = 14.5;
    const boxH = boxPadY * 2 + rowCount * rowH;
    const boxBottom = afterMetaY - boxH;
    page.drawRectangle({
      x: margin,
      y: boxBottom,
      width: contentWidth,
      height: boxH,
      color: rgb(247 / 255, 251 / 255, 252 / 255),
      borderColor: rgb(217 / 255, 231 / 255, 233 / 255),
      borderWidth: 0.7,
    });
    const halfW = (contentWidth - 20) / 2;
    for (let i = 0; i < scopePairs.length; i++) {
      const [k, v] = scopePairs[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cellX = margin + 10 + col * (halfW + 10);
      const cellY = afterMetaY - boxPadY - 9 - row * rowH;
      const labelText = `${sanitizePdfText(k)}: `;
      page.drawText(labelText, {
        x: cellX,
        y: cellY,
        size: 7.8,
        font: fontBold,
        color: muted,
      });
      const labelW = fontBold.widthOfTextAtSize(labelText, 7.8);
      const maxValW = Math.max(40, halfW - labelW - 4);
      const valLine = wrapPdfText(v, fontRegular, 7.8, maxValW)[0] || "";
      page.drawText(valLine, {
        x: cellX + labelW,
        y: cellY,
        size: 7.8,
        font: fontRegular,
        color: ink,
      });
    }
    afterMetaY = boxBottom - 10;
  }

  // --- TABLE HEADER (#3c3c3c Charcoal Bar) ---
  const tableTop = afterMetaY;
  const headerH = 24;
  page.drawRectangle({
    x: margin,
    y: tableTop - headerH,
    width: contentWidth,
    height: headerH,
    color: tableHeaderBg,
  });

  const colNumX = margin + 12;
  const colDescX = margin + 40;
  const colQtyRight = rightEdge - 134;
  const colRateRight = rightEdge - 72;
  const colAmtRight = rightEdge - 10;
  const descMaxW = colQtyRight - colDescX - 24;

  const thY = tableTop - 15.5;
  page.drawText("#", { x: colNumX, y: thY, size: 8.8, font: fontRegular, color: white });
  page.drawText("Description", { x: colDescX, y: thY, size: 8.8, font: fontRegular, color: white });
  drawRightAlignedText(page, "Qty", colQtyRight, thY, 8.8, fontRegular, white);
  drawRightAlignedText(page, "Rate", colRateRight, thY, 8.8, fontRegular, white);
  drawRightAlignedText(page, "Amount", colAmtRight, thY, 8.8, fontRegular, white);

  // --- TABLE ROWS ---
  let cursorY = tableTop - headerH;
  const compact = opts.rows.length >= 5;
  const visibleRows = opts.rows.slice(0, 10);

  visibleRows.forEach((row, idx) => {
    const subLines = row.subtitle
      ? wrapPdfText(row.subtitle, fontRegular, compact ? 7.3 : 7.8, descMaxW).slice(
          0,
          compact ? 1 : 2
        )
      : [];
    const rowH = compact
      ? subLines.length > 0
        ? 27
        : 20
      : subLines.length > 0
        ? 24 + subLines.length * 10
        : 26;
    const rowBottom = cursorY - rowH;
    const textY = subLines.length > 0 ? cursorY - 12.5 : rowBottom + rowH / 2 - 3;

    page.drawText(String(idx + 1), {
      x: colNumX,
      y: textY,
      size: compact ? 8.4 : 9,
      font: fontRegular,
      color: bodyGray,
    });
    page.drawText(sanitizePdfText(row.description).slice(0, 58), {
      x: colDescX,
      y: textY,
      size: compact ? 8.6 : 9.2,
      font: fontRegular,
      color: ink,
    });
    subLines.forEach((sl, sIdx) => {
      page.drawText(sl, {
        x: colDescX,
        y: textY - 10.5 - sIdx * 9.5,
        size: compact ? 7.2 : 7.8,
        font: fontRegular,
        color: muted,
      });
    });

    const numSize = compact ? 8.4 : 9;
    drawRightAlignedText(page, formatNum(row.qty), colQtyRight, textY, numSize, fontRegular, bodyGray);
    drawRightAlignedText(page, formatNum(row.rate), colRateRight, textY, numSize, fontRegular, bodyGray);
    drawRightAlignedText(page, formatNum(row.amount), colAmtRight, textY, numSize, fontRegular, ink);

    page.drawLine({
      start: { x: margin, y: rowBottom },
      end: { x: rightEdge, y: rowBottom },
      thickness: 0.65,
      color: ruleLine,
    });

    cursorY = rowBottom;
  });

  // --- RIGHT-ALIGNED TOTALS BLOCK ---
  const totalsLabelRightX = rightEdge - 92;
  const totalsBoxX = rightEdge - 252;
  let totY = cursorY - 18;

  drawRightAlignedText(page, "Sub Total", totalsLabelRightX, totY, 9.2, fontRegular, bodyGray);
  drawRightAlignedText(page, formatNum(opts.subTotalExGst), colAmtRight, totY, 9.2, fontRegular, ink);
  totY -= 21;

  drawRightAlignedText(page, "GST (10%)", totalsLabelRightX, totY, 9.2, fontRegular, bodyGray);
  drawRightAlignedText(page, formatNum(opts.gstAmount), colAmtRight, totY, 9.2, fontRegular, ink);
  totY -= 22;

  drawRightAlignedText(page, "Total", totalsLabelRightX, totY, 9.6, fontBold, ink);
  drawRightAlignedText(page, formatDollar(opts.totalInclGst), colAmtRight, totY, 9.6, fontBold, ink);
  totY -= 14;

  // Optional Payment Deductions (Advance Deposit / Balance Payments Made)
  if (opts.paymentDeductions && opts.paymentDeductions.length > 0) {
    for (const p of opts.paymentDeductions.slice(0, 4)) {
      totY -= 14;
      drawRightAlignedText(
        page,
        sanitizePdfText(p.label).slice(0, 48),
        totalsLabelRightX,
        totY,
        8.2,
        fontRegular,
        rgb(21 / 255, 128 / 255, 61 / 255)
      );
      drawRightAlignedText(
        page,
        formatDollar(Math.abs(p.amount)),
        colAmtRight,
        totY,
        8.6,
        fontBold,
        rgb(21 / 255, 128 / 255, 61 / 255)
      );
    }
    totY -= 10;
  }

  // Light-grey Balance Due highlight strip (matching reference screenshot)
  const balH = 28;
  const balBottom = totY - balH;
  page.drawRectangle({
    x: totalsBoxX,
    y: balBottom,
    width: rightEdge - totalsBoxX,
    height: balH,
    color: balanceRowBg,
  });
  drawRightAlignedText(
    page,
    opts.balanceLabel,
    totalsLabelRightX,
    balBottom + 10,
    9.6,
    fontBold,
    ink
  );
  drawRightAlignedText(
    page,
    formatDollar(opts.balanceAmount),
    colAmtRight,
    balBottom + 10,
    9.8,
    fontBold,
    ink
  );

  // --- FOOTER NOTES BLOCK (exact Squeaky Kleaners notes from reference image) ---
  let noteY = Math.min(balBottom - 30, 232);
  if (noteY < 135) noteY = balBottom - 16;

  const drawNoteLine = (text: string, bold = false, gapAfter = 11.5) => {
    if (noteY < 32) return;
    const wrapped = wrapPdfText(text, bold ? fontBold : fontRegular, 8.3, contentWidth);
    for (const wl of wrapped) {
      if (noteY < 32) return;
      page.drawText(wl, {
        x: margin,
        y: noteY,
        size: 8.3,
        font: bold ? fontBold : fontRegular,
        color: bodyGray,
      });
      noteY -= 11;
    }
    noteY -= Math.max(0, gapAfter - 11);
  };

  if (opts.extraScopeLines && opts.extraScopeLines.length > 0) {
    drawNoteLine(opts.extraScopeLines.join("  |  "), false, 15);
  }

  drawNoteLine(
    opts.docTitle === "Quotation"
      ? "Thanks for your enquiry. Please note that this quote includes 10% GST."
      : "Thanks for your business. Please note that this invoice includes GST.",
    false,
    16
  );
  drawNoteLine("Walls spot clean per hr $60 + gst", false, 11);
  drawNoteLine("Wall washing per wall - $25 to $50 depending upon condition", false, 16);
  drawNoteLine("Kitchen Cabinets & bathroom", false, 11);
  drawNoteLine(
    "Will be charged based upon the condition checked by cleaners arriving on job site",
    false,
    16
  );

  if (opts.paymentInstructionsLines && opts.paymentInstructionsLines.length > 0) {
    for (const pl of opts.paymentInstructionsLines) {
      drawNoteLine(pl, false, 11.5);
    }
  } else {
    drawNoteLine(
      "Payment Options: Square Online / QR (Card, Apple Pay, Google Pay), Bank Transfer, or Hand Cash.",
      false,
      11.5
    );
    drawNoteLine(
      `Queries: ${SUPPLIER.phone}  |  ${SUPPLIER.email}  |  ${SUPPLIER.website}`,
      false,
      11
    );
  }

  // Bottom thin rule
  page.drawLine({
    start: { x: margin, y: 24 },
    end: { x: rightEdge, y: 24 },
    thickness: 0.6,
    color: ruleLine,
  });

  // --- PAGE 2+: Service-Specific Terms & Conditions (automatically matched to serviceType) ---
  if (opts.includeTermsPage !== false) {
    const termsBundle = resolveServiceTerms(opts.serviceType);
    const termsSections =
      termsBundle.sections.length > 0
        ? termsBundle.sections
        : CUSTOMER_TERMS_SECTIONS;

    const addTermsPageHeader = (pageNum: number) => {
      const p = pdfDoc.addPage([595.28, 841.89]);
      let y = height - 44;
      p.drawText(
        sanitizePdfText(
          pageNum === 1
            ? termsBundle.title
            : `${termsBundle.title} (Continued)`
        ).slice(0, 62),
        {
          x: margin,
          y,
          size: 13.5,
          font: fontBold,
          color: ink,
        }
      );
      drawRightAlignedText(p, opts.docNumber, rightEdge, y + 2, 9.5, fontBold, accentCyan);
      y -= 13;
      p.drawText(
        `${SUPPLIER.legalName}  |  ${SUPPLIER.abnFormatted}  |  ${SUPPLIER.phone}  |  ${sanitizePdfText(termsBundle.link)}`,
        { x: margin, y, size: 7.4, font: fontRegular, color: muted }
      );
      y -= 9;
      p.drawLine({
        start: { x: margin, y },
        end: { x: rightEdge, y },
        thickness: 0.8,
        color: tableHeaderBg,
      });
      p.drawLine({
        start: { x: margin, y: 36 },
        end: { x: rightEdge, y: 36 },
        thickness: 0.6,
        color: ruleLine,
      });
      p.drawText(
        `${SUPPLIER.brandName}  |  ${SUPPLIER.abnFormatted}  |  ${SUPPLIER.email}  |  ${SUPPLIER.phone}`,
        { x: margin, y: 24, size: 7.6, font: fontRegular, color: muted }
      );
      return { page: p, y: y - 16 };
    };

    let termsPageCount = 1;
    let { page: curPage, y: y2 } = addTermsPageHeader(termsPageCount);

    const ensureSpace = (needed: number) => {
      if (y2 - needed < 46) {
        termsPageCount += 1;
        const next = addTermsPageHeader(termsPageCount);
        curPage = next.page;
        y2 = next.y;
      }
    };

    // Split a section's body into cleanly ordered numbered clauses & indented bullet items
    const parseOrderedTermsBlocks = (
      rawBody: string
    ): { kind: "clause" | "bullet" | "para"; leadBold?: string; text: string }[] => {
      const normalized = rawBody.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
      if (!normalized) return [];

      // Split before numbered sub-clauses like "11.1. ", "3.2. ", "1.1. "
      const clauseParts = normalized
        .split(/(?=(?:^|\s)\d+\.\d+\.\s)/g)
        .map((s) => s.trim())
        .filter(Boolean);

      const blocks: { kind: "clause" | "bullet" | "para"; leadBold?: string; text: string }[] = [];

      for (const part of clauseParts) {
        // Split inline dash bullets (" - Something; - Something") into indented bullet lines
        const bulletParts = part.split(/\s+-\s+(?=[A-Z0-9])/);
        const mainText = (bulletParts[0] || "").trim();

        if (mainText) {
          const leadMatch = mainText.match(/^(\d+\.\d+\.\s+[^:.]{2,65}:)\s*(.*)$/);
          if (leadMatch) {
            blocks.push({
              kind: "clause",
              leadBold: leadMatch[1].trim(),
              text: leadMatch[2].trim(),
            });
          } else if (/^\d+\.\d+\.\s/.test(mainText)) {
            blocks.push({ kind: "clause", text: mainText });
          } else {
            blocks.push({ kind: "para", text: mainText });
          }
        }

        for (let b = 1; b < bulletParts.length; b++) {
          const bText = bulletParts[b].trim();
          if (bText) {
            blocks.push({ kind: "bullet", text: bText });
          }
        }
      }

      return blocks;
    };

    for (const sec of termsSections) {
      const blocks = parseOrderedTermsBlocks(sec.body);

      // Keep section heading together with at least the first 3 lines of its content
      ensureSpace(44);

      // Subtle section heading bar
      curPage.drawRectangle({
        x: margin,
        y: y2 - 3,
        width: contentWidth,
        height: 15,
        color: rgb(243 / 255, 248 / 255, 249 / 255),
      });
      curPage.drawText(sanitizePdfText(sec.heading).slice(0, 92), {
        x: margin + 5,
        y: y2 + 1,
        size: 8.6,
        font: fontBold,
        color: accentCyan,
      });
      y2 -= 17;

      for (const blk of blocks) {
        if (blk.kind === "bullet") {
          const indentX = margin + 14;
          const bulletLines = wrapPdfText(
            blk.text,
            fontRegular,
            7.8,
            contentWidth - 18
          );
          ensureSpace(bulletLines.length * 10.2 + 3);
          bulletLines.forEach((l, idx) => {
            ensureSpace(11);
            if (idx === 0) {
              curPage.drawText("-", {
                x: margin + 6,
                y: y2,
                size: 8,
                font: fontBold,
                color: accentCyan,
              });
            }
            curPage.drawText(l, {
              x: indentX,
              y: y2,
              size: 7.8,
              font: fontRegular,
              color: bodyGray,
            });
            y2 -= 10.2;
          });
          y2 -= 2.5;
        } else if (blk.leadBold) {
          const boldHeading = sanitizePdfText(blk.leadBold);
          const bodyLines = blk.text
            ? wrapPdfText(blk.text, fontRegular, 7.9, contentWidth - 10)
            : [];
          ensureSpace(11 + Math.min(2, bodyLines.length) * 10.4 + 4);
          curPage.drawText(boldHeading, {
            x: margin + 4,
            y: y2,
            size: 8.0,
            font: fontBold,
            color: ink,
          });
          y2 -= 10.8;
          for (const l of bodyLines) {
            ensureSpace(11);
            curPage.drawText(l, {
              x: margin + 10,
              y: y2,
              size: 7.9,
              font: fontRegular,
              color: bodyGray,
            });
            y2 -= 10.2;
          }
          y2 -= 4.5;
        } else {
          const paraLines = wrapPdfText(
            blk.text,
            fontRegular,
            7.9,
            contentWidth - 4
          );
          ensureSpace(Math.min(3, paraLines.length) * 10.4 + 4);
          for (const l of paraLines) {
            ensureSpace(11);
            curPage.drawText(l, {
              x: margin + 4,
              y: y2,
              size: 7.9,
              font: fontRegular,
              color: bodyGray,
            });
            y2 -= 10.2;
          }
          y2 -= 4.5;
        }
      }
      y2 -= 5;
    }
  }

  return pdfDoc.save();
}

/**
 * Generates an official Squeaky Kleaners Quotation PDF (matching the clean white
 * Squeaky Kleaners invoice/quote layout) with full itemized scope & GST breakdown.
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
  forceSandbox?: boolean;
}): Promise<Uint8Array> {
  const isTaxInvoice = params.documentKind === "TAX_INVOICE";
  const validDays = params.validDays ?? 14;
  const totalIncl = Number(Math.max(0, params.totalAmount).toFixed(2));
  const subTotalEx = Number((totalIncl / 1.1).toFixed(2));
  const gstAmt = Number((totalIncl - subTotalEx).toFixed(2));

  const scope = parseQuoteScopeDetails(params.notes);
  const itemized = buildItemizedQuoteRows({
    serviceTitle: params.serviceType || "Cleaning Service",
    serviceAddress: params.serviceAddress,
    totalInclGst: totalIncl,
    scope,
  });

  const rows: StandardPdfRow[] = itemized.map((li) => {
    const qtyNum = Math.max(1, Number(li.qty) || 1);
    const unitRate = Number((li.unitExGst / qtyNum).toFixed(2));
    return {
      description: li.title,
      subtitle: li.subtitle,
      qty: qtyNum,
      rate: unitRate,
      amount: li.unitExGst,
    };
  });

  const customerLines = [
    params.serviceAddress,
    [params.customerEmail, params.customerPhone].filter(Boolean).join(" | "),
    params.customerAbn ? `ABN: ${params.customerAbn}` : "",
  ].filter(Boolean);

  const displayTiming = cleanDisplayTiming(
    scope.timing,
    params.preferredDate,
    scope.parking
  );
  const displayExtra = cleanDisplayExtraNote(scope.extra, params.serviceAddress);

  const scopeSummaryRows: [string, string][] = [
    ["Service", params.serviceType || "Cleaning Service"],
    ...(scope.websiteRef ? [["Website Ref", scope.websiteRef] as [string, string]] : []),
    ...(params.preferredDate ? [["Preferred Date", params.preferredDate] as [string, string]] : []),
    ...(scope.items.length > 0
      ? [["Items Included", scope.items.join(", ")] as [string, string]]
      : []),
    ...(displayTiming ? [["Timing", displayTiming] as [string, string]] : []),
    ...(displayExtra ? [["Notes", displayExtra] as [string, string]] : []),
  ];

  return renderSqueakyStandardPdf({
    docTitle: isTaxInvoice ? "Tax Invoice" : "Quotation",
    docNumber: `# ${params.leadId}`,
    serviceType: params.serviceType,
    balanceLabel: isTaxInvoice ? "Balance Due" : "Total Quote",
    balanceAmount: totalIncl,
    customerName: params.customerName,
    customerLines,
    metaRows: [
      [isTaxInvoice ? "Invoice Date :" : "Quote Date :", formatAuDate(params.issuedAt)],
      ["Terms :", "Custom"],
      [
        isTaxInvoice ? "Due Date :" : "Valid Until :",
        formatAuDate(addDaysIso(params.issuedAt, validDays)),
      ],
    ],
    rows,
    subTotalExGst: subTotalEx,
    gstAmount: gstAmt,
    totalInclGst: totalIncl,
    scopeSummaryRows,
    paymentInstructionsLines: [
      "Booking Deposit: $100.00 + 10% GST ($10.00) = $110.00 AUD required to confirm booking (deducted from final balance).",
      "Accepted Payment Methods: We accept Square (Visa, Mastercard, American Express, Apple Pay, Google Pay, EFTPOS) and Instant Bank Transfer (PayID / OSKO).",
      `Queries: ${SUPPLIER.phone}  |  ${SUPPLIER.salesEmail}`,
    ],
    includeTermsPage: true,
    forceSandbox: params.forceSandbox,
  });
}

/**
 * Generates an official Squeaky Kleaners PAID Tax Invoice PDF for an Advance Deposit
 * or Balance Payment, matching the exact clean Squeaky Kleaners format.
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
  const paidIncl = Number(Math.max(0, params.amountPaid).toFixed(2));
  const subTotalEx = Number((paidIncl / 1.1).toFixed(2));
  const gstAmt = Number((paidIncl - subTotalEx).toFixed(2));

  const kindLabel =
    params.paymentKind === "DEPOSIT"
      ? "Booking Deposit ($100 + 10% GST)"
      : params.paymentKind === "BALANCE"
        ? "Service Balance Payment"
        : "Cleaning Service Payment";

  const methodLabel =
    params.paymentMethod === "CASH_TO_CLEANER" ||
    params.paymentMethod === "HAND_CASH"
      ? "Hand Cash (Paid to Cleaner)"
      : params.paymentMethod === "CASH_TO_COMPANY"
        ? "Hand Cash (Paid to Company)"
        : params.paymentMethod === "BANK_TRANSFER"
          ? "Bank Transfer (Verified)"
          : "Square Online Payment";

  const scope = parseQuoteScopeDetails(params.notes);
  const subParts = [
    params.serviceType || "",
    scope.items.length > 0 ? `Items: ${scope.items.join(", ")}` : "",
  ].filter(Boolean);

  const customerLines = [
    params.serviceAddress || "",
    [params.customerEmail, params.customerPhone].filter(Boolean).join(" | "),
    params.customerAbn ? `ABN: ${params.customerAbn}` : "",
  ].filter(Boolean);

  const extraScopeLines = [
    params.jobId ? `Job Ref: ${params.jobId}` : params.leadId ? `Lead Ref: ${params.leadId}` : "",
    `Payment Method: ${methodLabel}`,
    params.reference ? `Receipt Ref: ${params.reference}` : "",
    params.jobTotal && params.jobTotal > 0
      ? `Overall Job Total (incl. GST): ${formatDollar(params.jobTotal)}`
      : "",
  ].filter(Boolean);

  return renderSqueakyStandardPdf({
    docTitle: "Tax Invoice",
    docNumber: `# ${params.invoiceNumber}`,
    serviceType: params.serviceType,
    balanceLabel: "Total Paid",
    balanceAmount: paidIncl,
    customerName: params.customerName,
    customerLines,
    metaRows: [
      ["Invoice Date :", formatAuDate(params.paidAt)],
      ["Terms :", "Paid"],
      ["Paid Date :", formatAuDate(params.paidAt)],
    ],
    rows: [
      {
        description: kindLabel,
        subtitle: subParts.join(" | ") || undefined,
        qty: 1,
        rate: subTotalEx,
        amount: subTotalEx,
      },
    ],
    subTotalExGst: subTotalEx,
    gstAmount: gstAmt,
    totalInclGst: paidIncl,
    paymentDeductions: [{ label: `Payment Made (${methodLabel})`, amount: paidIncl }],
    extraScopeLines,
    paymentInstructionsLines: [
      `Payment Status: PAID IN FULL (${formatDollar(paidIncl)} AUD received via ${methodLabel}).`,
      `Queries: ${SUPPLIER.phone}  |  ${SUPPLIER.email}`,
    ],
    includeTermsPage: true,
  });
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

export interface FinalInvoiceCustomItem {
  description: string;
  subtitle?: string;
  qty?: number;
  rateExGst: number;
}

/**
 * Generates a complete, ATO-compliant Final Job Tax Invoice PDF on job completion
 * matching the exact clean Squeaky Kleaners format with itemized services (or custom
 * edited line items), Excluded/Work Not Done list, client acknowledgement, GST,
 * and every payment received (Advance Deposit + Final Balance).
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
  customLineItems?: FinalInvoiceCustomItem[];
  excludedItems?: string[];
  clientDisclaimer?: string | null;
  docTitle?: string;
}): Promise<Uint8Array> {
  const totalPaid = Number(
    params.payments
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
      .toFixed(2)
  );

  const hasCustomItems =
    Array.isArray(params.customLineItems) && params.customLineItems.length > 0;

  let rows: StandardPdfRow[];
  let subTotalEx: number;
  let gstAmt: number;
  let overallTotal: number;

  if (hasCustomItems) {
    rows = params.customLineItems!.map((ci) => {
      const qtyNum = Math.max(1, Number(ci.qty) || 1);
      const rate = Number((Number(ci.rateExGst) || 0).toFixed(2));
      const amt = Number((rate * qtyNum).toFixed(2));
      return {
        description: ci.description,
        subtitle: ci.subtitle,
        qty: qtyNum,
        rate,
        amount: amt,
      };
    });
    subTotalEx = Number(
      rows.reduce((sum, r) => sum + r.amount, 0).toFixed(2)
    );
    gstAmt = Number((subTotalEx * 0.1).toFixed(2));
    overallTotal = Number((subTotalEx + gstAmt).toFixed(2));
  } else {
    overallTotal = Number(
      (params.jobTotal > 0 ? params.jobTotal : totalPaid).toFixed(2)
    );
    subTotalEx = Number((overallTotal / 1.1).toFixed(2));
    gstAmt = Number((overallTotal - subTotalEx).toFixed(2));

    const scope = parseQuoteScopeDetails(params.notes);
    const itemized = buildItemizedQuoteRows({
      serviceTitle: params.serviceType || "Cleaning Service",
      serviceAddress: params.serviceAddress,
      totalInclGst: overallTotal,
      scope,
    });

    rows = itemized.map((li) => {
      const qtyNum = Math.max(1, Number(li.qty) || 1);
      const unitRate = Number((li.unitExGst / qtyNum).toFixed(2));
      return {
        description: li.title,
        subtitle: li.subtitle,
        qty: qtyNum,
        rate: unitRate,
        amount: li.unitExGst,
      };
    });
  }

  const scope = parseQuoteScopeDetails(params.notes);
  const balanceDue = Math.max(0, Number((overallTotal - totalPaid).toFixed(2)));

  const paymentDeductions: StandardPdfPaymentDeduction[] = params.payments
    .filter((p) => Number(p.amount) > 0)
    .map((p) => {
      const k =
        p.kind === "DEPOSIT"
          ? "Booking Deposit"
          : p.kind === "BALANCE"
            ? "Balance Payment"
            : "Payment";
      const m =
        p.method === "CASH_TO_CLEANER" || p.method === "HAND_CASH"
          ? "Hand Cash"
          : p.method === "CASH_TO_COMPANY"
            ? "Cash"
            : p.method === "BANK_TRANSFER"
              ? "Bank Transfer"
              : "Square";
      return {
        label: `${k} (${m} - ${formatAuDate(p.paidAt)})`,
        amount: Number(p.amount),
      };
    });

  const customerLines = [
    params.serviceAddress,
    [params.customerEmail, params.customerPhone].filter(Boolean).join(" | "),
  ].filter(Boolean);

  const displayTiming = cleanDisplayTiming(
    scope.timing,
    params.scheduledDate,
    scope.parking
  );
  const displayExtra = cleanDisplayExtraNote(scope.extra, params.serviceAddress);

  const scopeSummaryRows: [string, string][] = [
    ["Service", params.serviceType || "Cleaning Service"],
    ["Job Ref", params.jobId],
    ...(params.scheduledDate ? [["Service Date", params.scheduledDate] as [string, string]] : []),
    ...(scope.websiteRef ? [["Website Ref", scope.websiteRef] as [string, string]] : []),
    ...(scope.items.length > 0
      ? [["Items Included", scope.items.join(", ")] as [string, string]]
      : []),
    ...(displayTiming ? [["Timing", displayTiming] as [string, string]] : []),
    ...(displayExtra ? [["Notes", displayExtra] as [string, string]] : []),
  ];

  const excludedClean = (params.excludedItems || [])
    .map((s) => s.trim())
    .filter(Boolean);
  const disclaimerClean = (params.clientDisclaimer || "").trim();

  const paymentNotes: string[] = [];
  if (excludedClean.length > 0) {
    paymentNotes.push(`Excluded (Work Not Done): ${excludedClean.join("  |  ")}`);
  }
  if (disclaimerClean) {
    paymentNotes.push(disclaimerClean);
  }
  paymentNotes.push(
    balanceDue <= 0
      ? `Total Paid: ${formatDollar(totalPaid)} AUD - Paid in Full. Thank you for choosing Squeaky Kleaners!`
      : `Total Paid: ${formatDollar(totalPaid)} AUD  |  Remaining Balance Due: ${formatDollar(balanceDue)} AUD`
  );
  if (balanceDue > 0) {
    paymentNotes.push(
      `Bank Transfer Details: Account Name: SQUEAKY KLEANERS PTY LTD  |  BSB: 067873  |  Account No: 13323646  |  Ref: ${params.jobId}`
    );
  }
  paymentNotes.push(`Queries: ${SUPPLIER.phone}  |  ${SUPPLIER.email}`);

  return renderSqueakyStandardPdf({
    docTitle: params.docTitle || "Tax Invoice",
    docNumber: `# ${params.invoiceNumber}`,
    serviceType: params.serviceType,
    balanceLabel: balanceDue <= 0 ? "Total Paid" : "Balance Due",
    balanceAmount: balanceDue <= 0 ? totalPaid : balanceDue,
    customerName: params.customerName,
    customerLines,
    metaRows: [
      ["Invoice Date :", formatAuDate(params.issuedAt)],
      ["Terms :", balanceDue <= 0 ? "Paid in Full" : "Custom"],
      ["Due Date :", formatAuDate(params.issuedAt)],
    ],
    rows,
    subTotalExGst: subTotalEx,
    gstAmount: gstAmt,
    totalInclGst: overallTotal,
    paymentDeductions,
    scopeSummaryRows,
    paymentInstructionsLines: paymentNotes,
    includeTermsPage: true,
  });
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
