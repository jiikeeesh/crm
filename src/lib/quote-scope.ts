/**
 * Parses structured website quote / lead notes such as:
 * "Website Ref: WEB-20261229-162525 | Items: 1× Standard Bedrooms, 1× Two-Seater Sofa, ... | Floor: 1st floor, stairs only ($50 labour) | Parking: Free street parking nearby (Free) | Timing: This week"
 *
 * Used by both Quote/Tax Invoice PDFs (`quote-pdf.ts`) and customer emails (`titan-smtp.ts`)
 * so customers always see the exact items, floor/stairs labour, parking, timing, and full GST total.
 */

export interface ParsedQuoteScope {
  websiteRef: string | null;
  items: string[];
  floor: string | null;
  floorFeeExGst: number;
  parking: string | null;
  parkingFeeExGst: number;
  timing: string | null;
  extra: string | null;
  plainNote: string | null;
  hasDetails: boolean;
}

function extractDollarFee(text?: string | null): number {
  if (!text) return 0;
  if (/\(\s*free\s*\)/i.test(text)) return 0;
  const m = text.match(/\$(\d+(?:\.\d{1,2})?)/);
  if (!m) return 0;
  const val = Number(m[1]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function parseQuoteScopeDetails(rawNotes?: string | null): ParsedQuoteScope {
  const empty: ParsedQuoteScope = {
    websiteRef: null,
    items: [],
    floor: null,
    floorFeeExGst: 0,
    parking: null,
    parkingFeeExGst: 0,
    timing: null,
    extra: null,
    plainNote: null,
    hasDetails: false,
  };

  const trimmed = String(rawNotes || "").trim();
  if (!trimmed) return empty;

  // Check if pipe-delimited structured website quote notes
  const hasStructuredKeys =
    /\b(?:Items|Floor|Parking|Timing|Website Ref)\s*:/i.test(trimmed);

  if (!hasStructuredKeys) {
    return {
      ...empty,
      plainNote: trimmed.slice(0, 320),
      hasDetails: true,
    };
  }

  const parts = trimmed
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);

  const result: ParsedQuoteScope = { ...empty };
  const leftover: string[] = [];

  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    if (colonIdx === -1) {
      leftover.push(part);
      continue;
    }
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "website ref" || key === "ref") {
      result.websiteRef = val;
    } else if (key === "items" || key === "item" || key === "selected items") {
      result.items = val
        .split(",")
        .map((s) => s.replace(/×/g, "x").trim())
        .filter(Boolean);
    } else if (key === "floor" || key === "access" || key === "stairs") {
      result.floor = val;
      result.floorFeeExGst = extractDollarFee(val);
    } else if (key === "parking") {
      result.parking = val;
      result.parkingFeeExGst = extractDollarFee(val);
    } else if (key === "timing" || key === "schedule") {
      result.timing = val;
    } else if (key === "extra" || key === "notes" || key === "additional info") {
      result.extra = val;
    } else {
      leftover.push(part);
    }
  }

  if (leftover.length > 0 && !result.extra) {
    result.extra = leftover.join(" | ");
  }

  result.hasDetails = Boolean(
    result.websiteRef ||
      result.items.length > 0 ||
      result.floor ||
      result.parking ||
      result.timing ||
      result.extra
  );

  return result;
}

export interface QuoteLineItem {
  title: string;
  subtitle?: string;
  qty: string;
  unitExGst: number;
  gst: number;
  totalInclGst: number;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Builds ATO-compliant line items from the overall total (incl. GST) and parsed scope details.
 * If explicit Floor/Parking labour fees are present and fit inside the subtotal (ex. GST),
 * they are broken out cleanly as separate line items so every dollar adds up to the exact total!
 */
export function buildItemizedQuoteRows(params: {
  serviceTitle: string;
  serviceAddress?: string | null;
  totalInclGst: number;
  scope: ParsedQuoteScope;
}): QuoteLineItem[] {
  const totalIncl = r2(Math.max(0, params.totalInclGst));
  const totalEx = r2(totalIncl / 1.1);
  const totalGst = r2(totalIncl - totalEx);

  const floorEx = params.scope.floorFeeExGst;
  const parkingEx = params.scope.parkingFeeExGst;
  const extraFeesEx = r2(floorEx + parkingEx);

  const canSplitExtras = extraFeesEx > 0 && extraFeesEx < totalEx;

  const itemsText =
    params.scope.items.length > 0
      ? `Items: ${params.scope.items.join(", ")}`
      : params.serviceAddress
        ? `Property: ${params.serviceAddress}`
        : undefined;

  if (!canSplitExtras) {
    return [
      {
        title: params.serviceTitle || "Cleaning Service",
        subtitle: itemsText,
        qty: "1",
        unitExGst: totalEx,
        gst: totalGst,
        totalInclGst: totalIncl,
      },
    ];
  }

  const rows: QuoteLineItem[] = [];
  let runningEx = 0;
  let runningIncl = 0;

  // 1. Primary Cleaning Service & Selected Items
  const baseEx = r2(totalEx - extraFeesEx);
  const baseGst = r2(baseEx * 0.1);
  const baseIncl = r2(baseEx + baseGst);
  runningEx += baseEx;
  runningIncl += baseIncl;

  rows.push({
    title: params.serviceTitle || "Cleaning Service",
    subtitle: itemsText,
    qty: "1",
    unitExGst: baseEx,
    gst: baseGst,
    totalInclGst: baseIncl,
  });

  // 2. Floor / Stairs Access Labour (if applicable)
  if (floorEx > 0) {
    const isLast = parkingEx <= 0;
    const lineEx = isLast ? r2(totalEx - runningEx) : floorEx;
    const lineIncl = isLast ? r2(totalIncl - runningIncl) : r2(lineEx * 1.1);
    const lineGst = r2(lineIncl - lineEx);
    runningEx += lineEx;
    runningIncl += lineIncl;

    rows.push({
      title: "Floor / Access Labour",
      subtitle: params.scope.floor || undefined,
      qty: "1",
      unitExGst: lineEx,
      gst: lineGst,
      totalInclGst: lineIncl,
    });
  }

  // 3. Parking Fee (if non-free)
  if (parkingEx > 0) {
    const lineEx = r2(totalEx - runningEx);
    const lineIncl = r2(totalIncl - runningIncl);
    const lineGst = r2(lineIncl - lineEx);

    rows.push({
      title: "Parking Fee",
      subtitle: params.scope.parking || undefined,
      qty: "1",
      unitExGst: lineEx,
      gst: lineGst,
      totalInclGst: lineIncl,
    });
  }

  return rows;
}
