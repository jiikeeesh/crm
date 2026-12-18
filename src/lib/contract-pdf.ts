import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import {
  COMPANY,
  CONTRACT_INTRO,
  CONTRACT_SECTIONS,
  CONTRACT_SUBTITLE,
  CONTRACT_TITLE,
  formatAuDate,
  formatAuDateTime,
  formatPayStructure,
  type ContractFormValues,
} from "@/lib/contract-template";
import { DIRECTOR_SIGNATURE_PNG_BASE64 } from "@/lib/director-signature";

export interface ContractPdfInput {
  id: string;
  roleTitle: string;
  payType: string;
  payRate: number;
  createdAt: string;
  form: ContractFormValues;
  signatureType: string;
  signatureData: string;
  signedAt: string;
  signerIp: string;
  signerUserAgent: string;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 54;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = 64;

const NAVY = rgb(0.059, 0.122, 0.22);
const TEAL = rgb(0.039, 0.373, 0.369);
const BLUE = rgb(0.016, 0.42, 0.82);
const INK = rgb(0.1, 0.14, 0.2);
const MUTED = rgb(0.4, 0.45, 0.53);
const LINE = rgb(0.85, 0.88, 0.92);
const SOFT = rgb(0.96, 0.97, 0.99);

// Standard PDF fonts only support WinAnsi characters.
function clean(text: string): string {
  return text
    .replace(/\u2714|\u2713/g, "[x]")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2018\u2019\u201C\u201D\u2022\u2013\u2014]/g, "?");
}

function decodeBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function buildContractPdf(
  input: ContractPdfInput
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Subcontractor Services Agreement ${input.id}`);
  pdf.setAuthor(COMPANY.legalName);
  pdf.setSubject("Sole Trader / Subcontractor Services Agreement");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const script = await pdf.embedFont(StandardFonts.TimesRomanItalic);

  let page: PDFPage = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN - 6;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < BOTTOM_LIMIT) newPage();
  };

  const wrap = (
    text: string,
    font: PDFFont,
    size: number,
    maxWidth: number
  ): string[] => {
    const words = clean(text).split(" ").filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length > 0 ? lines : [""];
  };

  const paragraph = (
    text: string,
    opts: {
      font?: PDFFont;
      size?: number;
      indent?: number;
      color?: ReturnType<typeof rgb>;
      gap?: number;
    } = {}
  ) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 9.5;
    const indent = opts.indent ?? 0;
    const color = opts.color ?? INK;
    const leading = size * 1.45;
    const lines = wrap(text, font, size, CONTENT_W - indent);
    for (const line of lines) {
      ensureSpace(leading);
      page.drawText(line, { x: MARGIN + indent, y: y - size, size, font, color });
      y -= leading;
    }
    y -= opts.gap ?? 4;
  };

  const bullet = (text: string, indent = 14) => {
    const size = 9.5;
    const leading = size * 1.45;
    const lines = wrap(text, regular, size, CONTENT_W - indent - 12);
    lines.forEach((line, i) => {
      ensureSpace(leading);
      if (i === 0) {
        page.drawText("\u2022", {
          x: MARGIN + indent,
          y: y - size,
          size,
          font: regular,
          color: BLUE,
        });
      }
      page.drawText(line, {
        x: MARGIN + indent + 12,
        y: y - size,
        size,
        font: regular,
        color: INK,
      });
      y -= leading;
    });
    y -= 1.5;
  };

  const heading = (text: string) => {
    ensureSpace(46); // keep heading with at least first lines
    y -= 8;
    const lines = wrap(text, bold, 10.5, CONTENT_W);
    for (const line of lines) {
      page.drawText(line, {
        x: MARGIN,
        y: y - 10.5,
        size: 10.5,
        font: bold,
        color: NAVY,
      });
      y -= 15;
    }
    page.drawLine({
      start: { x: MARGIN, y: y + 2 },
      end: { x: PAGE_W - MARGIN, y: y + 2 },
      thickness: 0.6,
      color: LINE,
    });
    y -= 6;
  };

  const kvRows = (rows: [string, string][], labelW = 150) => {
    for (const [label, value] of rows) {
      const size = 9.5;
      const lines = wrap(value || "\u2014", regular, size, CONTENT_W - labelW - 20);
      const rowH = Math.max(22, lines.length * size * 1.4 + 10);
      ensureSpace(rowH);
      page.drawRectangle({
        x: MARGIN,
        y: y - rowH,
        width: CONTENT_W,
        height: rowH,
        color: SOFT,
        borderColor: LINE,
        borderWidth: 0.6,
      });
      page.drawText(clean(label), {
        x: MARGIN + 10,
        y: y - 14,
        size: 8.5,
        font: bold,
        color: MUTED,
      });
      lines.forEach((line, i) => {
        page.drawText(line, {
          x: MARGIN + labelW,
          y: y - 14 - i * size * 1.4,
          size,
          font: regular,
          color: INK,
        });
      });
      y -= rowH;
    }
    y -= 6;
  };

  // ---- Title banner -------------------------------------------------------
  page.drawRectangle({ x: 0, y: PAGE_H - 96, width: PAGE_W, height: 96, color: NAVY });
  page.drawRectangle({ x: 0, y: PAGE_H - 4, width: PAGE_W, height: 4, color: BLUE });
  page.drawText("SQUEAKY KLEANERS", {
    x: MARGIN,
    y: PAGE_H - 34,
    size: 11,
    font: bold,
    color: rgb(0.58, 0.77, 0.99),
  });
  page.drawText(CONTRACT_TITLE, {
    x: MARGIN,
    y: PAGE_H - 56,
    size: 15,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(clean(CONTRACT_SUBTITLE), {
    x: MARGIN,
    y: PAGE_H - 74,
    size: 9.5,
    font: regular,
    color: rgb(0.8, 0.86, 0.95),
  });
  page.drawText(`Contract ${input.id}`, {
    x: PAGE_W - MARGIN - bold.widthOfTextAtSize(`Contract ${input.id}`, 9.5),
    y: PAGE_H - 34,
    size: 9.5,
    font: bold,
    color: rgb(1, 1, 1),
  });
  y = PAGE_H - 118;

  const partyTable = (
    bannerTitle: string,
    rows: [string, string][],
    labelW = 150
  ) => {
    const headerH = 24;
    ensureSpace(headerH + 26);
    page.drawRectangle({
      x: MARGIN,
      y: y - headerH,
      width: CONTENT_W,
      height: headerH,
      color: TEAL,
      borderColor: TEAL,
      borderWidth: 0.6,
    });
    page.drawText(clean(bannerTitle), {
      x: MARGIN + 10,
      y: y - 16,
      size: 9.5,
      font: bold,
      color: rgb(1, 1, 1),
    });
    y -= headerH;
    kvRows(rows, labelW);
  };

  // ---- Preamble ----------------------------------------------------------
  const signDateFormatted = formatAuDate(input.signedAt);
  paragraph(`${CONTRACT_INTRO} ${signDateFormatted}`, { gap: 6 });

  // ---- Parties -----------------------------------------------------------
  heading("PARTIES");
  partyTable("1. The Company (\u201CCompany\u201D)", [
    ["Legal Name", COMPANY.legalName],
    ["ABN", COMPANY.abn],
    ["Registered Address", COMPANY.address],
  ]);
  partyTable(
    "2. The Contractor (Sole Trader / Subcontractor) (\u201CContractor\u201D)",
    [
      ["Full Legal Name", input.form.fullLegalName],
      ["ABN", input.form.abn],
      ["Address", input.form.address],
      ["Phone", input.form.phone],
      ["Email", input.form.email],
    ]
  );

  // ---- Engagement details ------------------------------------------------
  heading("ENGAGEMENT DETAILS");
  kvRows([
    ["Role / Service Type", input.roleTitle],
    ["Payment Structure", formatPayStructure(input.payType, input.payRate)],
    ["Start Date", formatAuDate(input.form.startDate)],
    ["GST Registered", input.form.gstRegistered ? "Yes" : "No"],
  ]);

  // ---- Contract clauses --------------------------------------------------
  for (const section of CONTRACT_SECTIONS) {
    heading(section.heading);
    for (const clause of section.clauses) {
      const lead = clause.n ? `${clause.n}  ${clause.text}` : clause.text;
      paragraph(lead, { gap: clause.bullets ? 2 : 4 });
      if (clause.bullets) {
        for (const b of clause.bullets) bullet(b);
        if (clause.after) paragraph(clause.after, { indent: 14, gap: 4 });
        else y -= 2;
      }
    }
  }

  // ---- Contractor supporting details ------------------------------------
  heading("CONTRACTOR SUPPORTING DETAILS");
  const emergencySummary =
    input.form.emergencyName || input.form.emergencyPhone
      ? [
          input.form.emergencyName,
          input.form.emergencyRelationship
            ? `(${input.form.emergencyRelationship})`
            : "",
          input.form.emergencyPhone ? `\u2014 ${input.form.emergencyPhone}` : "",
        ]
          .filter(Boolean)
          .join(" ")
      : "Not provided at signing";
  kvRows([
    ["Emergency Contact", emergencySummary],
    ["Bank Account Name", input.form.bankAccountName || "Not provided at signing"],
    ["BSB", input.form.bankBsb || "Not provided at signing"],
    ["Account Number", input.form.bankAccountNumber || "Not provided at signing"],
    [
      "Public Liability Insurance",
      input.form.insuranceProvider
        ? `${input.form.insuranceProvider}${
            input.form.insurancePolicyNumber
              ? ` \u2014 Policy ${input.form.insurancePolicyNumber}`
              : ""
          }`
        : "Not provided at signing",
    ],
  ]);

  // ---- Signatures --------------------------------------------------------
  ensureSpace(240);
  heading("SIGNATURES");

  const boxW = CONTENT_W / 2;
  const headerH = 24;
  const boxH = 196;
  const boxTop = y;
  const leftX = MARGIN;
  const rightX = MARGIN + boxW;

  // Outer two-column table matching the official Word agreement
  const drawSigColumn = (x: number, title: string) => {
    page.drawRectangle({
      x,
      y: boxTop - boxH,
      width: boxW,
      height: boxH,
      borderColor: LINE,
      borderWidth: 0.8,
      color: rgb(1, 1, 1),
    });
    page.drawRectangle({
      x,
      y: boxTop - headerH,
      width: boxW,
      height: headerH,
      color: NAVY,
    });
    page.drawText(clean(title), {
      x: x + 10,
      y: boxTop - 16,
      size: 9,
      font: bold,
      color: rgb(1, 1, 1),
    });
  };

  drawSigColumn(leftX, "For the Company");
  drawSigColumn(rightX, "Contractor (Sole Trader / Subcontractor)");

  const drawStackedField = (
    x: number,
    topY: number,
    label: string,
    value: string
  ) => {
    page.drawText(clean(label), {
      x: x + 10,
      y: topY,
      size: 7.5,
      font: bold,
      color: NAVY,
    });
    page.drawText(clean(value || "\u2014").slice(0, 44), {
      x: x + 10,
      y: topY - 13,
      size: 9.5,
      font: regular,
      color: INK,
    });
    page.drawLine({
      start: { x: x + 10, y: topY - 18 },
      end: { x: x + boxW - 10, y: topY - 18 },
      thickness: 0.7,
      color: NAVY,
    });
  };

  // Company column (Date always matches the contract sign date)
  drawStackedField(leftX, boxTop - 38, "Name", COMPANY.signatoryName);
  drawStackedField(leftX, boxTop - 68, "Title", COMPANY.signatoryTitle);
  drawStackedField(leftX, boxTop - 98, "Date", signDateFormatted);
  page.drawText("Signature", {
    x: leftX + 10,
    y: boxTop - 128,
    size: 7.5,
    font: bold,
    color: NAVY,
  });

  try {
    const dirPng = await pdf.embedPng(
      decodeBase64(DIRECTOR_SIGNATURE_PNG_BASE64)
    );
    const maxW = boxW - 40;
    const maxH = 44;
    const scale = Math.min(maxW / dirPng.width, maxH / dirPng.height, 1);
    const w = dirPng.width * scale;
    const h = dirPng.height * scale;
    page.drawImage(dirPng, {
      x: leftX + 12,
      y: boxTop - 178 + (maxH - h) / 2,
      width: w,
      height: h,
    });
  } catch {
    page.drawText(clean(COMPANY.signatoryName), {
      x: leftX + 10,
      y: boxTop - 166,
      size: 20,
      font: script,
      color: NAVY,
    });
  }
  page.drawLine({
    start: { x: leftX + 10, y: boxTop - 180 },
    end: { x: leftX + boxW - 10, y: boxTop - 180 },
    thickness: 0.7,
    color: NAVY,
  });
  page.drawText("Authorised Company Signatory", {
    x: leftX + 10,
    y: boxTop - 190,
    size: 7,
    font: regular,
    color: MUTED,
  });

  // Contractor column (Name, ABN, Sign Date, and Digital Signature)
  drawStackedField(rightX, boxTop - 38, "Name", input.form.fullLegalName);
  drawStackedField(rightX, boxTop - 68, "ABN", input.form.abn);
  drawStackedField(rightX, boxTop - 98, "Date", signDateFormatted);
  page.drawText("Signature", {
    x: rightX + 10,
    y: boxTop - 128,
    size: 7.5,
    font: bold,
    color: NAVY,
  });

  if (input.signatureType === "DRAWN") {
    try {
      const png = await pdf.embedPng(
        decodeBase64(input.signatureData.replace(/^data:image\/png;base64,/, ""))
      );
      const maxW = boxW - 24;
      const maxH = 44;
      const scale = Math.min(maxW / png.width, maxH / png.height, 1);
      const w = png.width * scale;
      const h = png.height * scale;
      page.drawImage(png, {
        x: rightX + 12,
        y: boxTop - 178 + (maxH - h) / 2,
        width: w,
        height: h,
      });
    } catch {
      page.drawText(clean(input.form.fullLegalName).slice(0, 34), {
        x: rightX + 10,
        y: boxTop - 166,
        size: 18,
        font: script,
        color: NAVY,
      });
    }
  } else {
    page.drawText(
      clean(input.signatureData || input.form.fullLegalName).slice(0, 34),
      {
        x: rightX + 10,
        y: boxTop - 166,
        size: 20,
        font: script,
        color: NAVY,
      }
    );
  }
  page.drawLine({
    start: { x: rightX + 10, y: boxTop - 180 },
    end: { x: rightX + boxW - 10, y: boxTop - 180 },
    thickness: 0.7,
    color: NAVY,
  });
  page.drawText(
    input.signatureType === "DRAWN"
      ? `Digitally signed (drawn) on ${signDateFormatted}`
      : `Digitally signed (typed) on ${signDateFormatted}`,
    { x: rightX + 10, y: boxTop - 190, size: 7, font: regular, color: MUTED }
  );

  y = boxTop - boxH - 16;

  // ---- Audit trail -------------------------------------------------------
  ensureSpace(96);
  page.drawRectangle({
    x: MARGIN,
    y: y - 84,
    width: CONTENT_W,
    height: 84,
    color: SOFT,
    borderColor: LINE,
    borderWidth: 0.6,
  });
  page.drawText("ELECTRONIC SIGNATURE AUDIT TRAIL", {
    x: MARGIN + 10,
    y: y - 16,
    size: 8.5,
    font: bold,
    color: BLUE,
  });
  const auditLines: [string, string][] = [
    ["Signed at", `${formatAuDateTime(input.signedAt)} (Australia/Sydney)`],
    ["IP address", input.signerIp || "unknown"],
    ["Device", (input.signerUserAgent || "unknown").slice(0, 80)],
    ["Contract ref", input.id],
  ];
  auditLines.forEach(([k, v], i) => {
    page.drawText(clean(k), {
      x: MARGIN + 10,
      y: y - 32 - i * 12,
      size: 8,
      font: bold,
      color: MUTED,
    });
    page.drawText(clean(v), {
      x: MARGIN + 78,
      y: y - 32 - i * 12,
      size: 8,
      font: regular,
      color: INK,
    });
  });
  y -= 96;

  // ---- Footers on every page --------------------------------------------
  const pages = pdf.getPages();
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN, y: 46 },
      end: { x: PAGE_W - MARGIN, y: 46 },
      thickness: 0.5,
      color: LINE,
    });
    p.drawText(
      clean(`${COMPANY.legalName}  |  ABN ${COMPANY.abn}  |  Contract ${input.id}`),
      { x: MARGIN, y: 32, size: 7.5, font: regular, color: MUTED }
    );
    const label = `Page ${idx + 1} of ${pages.length}`;
    p.drawText(label, {
      x: PAGE_W - MARGIN - regular.widthOfTextAtSize(label, 7.5),
      y: 32,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
  });

  return pdf.save();
}
