import { lookupWebsiteItemPriceExGst } from "./website-price-catalog";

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

/**
 * Returns the exact human-friendly label for the `floor_access` field across all Squeaky Kleaners services:
 * - "Preferred Date" when it contains "Preferred Date: ..." (Homepage Hero/Bottom Quote)
 * - "Check-In Window" for Airbnb same-day check-in windows
 * - "Property Condition" for End of Lease, House, Spring Clean, Airbnb, Oven/Commercial condition ratings
 * - "Floor / Access" for Carpet, Upholstery, Mattress, Rug, and stair/lift access values
 */
export function getFloorAccessLabel(
  serviceType?: string | null,
  floorValue?: string | null
): string {
  const svc = String(serviceType || "").toLowerCase();
  const val = String(floorValue || "").toLowerCase();

  if (/^preferred\s*date\s*:/i.test(val)) {
    return "Preferred Date";
  }
  if (/check-in|turnover\s*window/i.test(val)) {
    return "Check-In Window";
  }
  if (/floor|stair|lift|elevator|ground/i.test(val)) {
    return "Floor / Access";
  }
  if (
    /lived-in|well-kept|built-up|build-up|overdue|base rate|condition|heavy|moderate|deep reset|restoration|grease|%\s*\)/i.test(
      val
    )
  ) {
    return "Property Condition";
  }
  if (/quoted on request/i.test(val)) {
    return "Site Access / Quote";
  }
  if (
    /end\s*of\s*lease|bond\s*clean|vacate|house\s*clean|spring|air\s*bnb|airbnb/i.test(
      svc
    )
  ) {
    return "Property Condition";
  }
  if (/oven|bbq|kitchen/i.test(svc)) {
    return "Appliance Condition";
  }
  if (/commercial|office|strata|builder/i.test(svc)) {
    return "Site Condition";
  }
  return "Floor / Access";
}

/**
 * Returns the exact human-friendly label for the `van_parking` field across all Squeaky Kleaners services:
 * - "Parking" when it contains parking / driveway / street / garage info (Carpet, Upholstery, Rubbish)
 * - "Property Access / Keys" for Smart Lock / Key Lockbox (Airbnb)
 * - "Quote Source" for "Homepage Hero Quote" / "Homepage Bottom Quote"
 * - "Preferred Time Slot" for Morning / Midday / Afternoon / Flexible / Turnover time windows
 */
export function getParkingOrSlotLabel(
  serviceType?: string | null,
  parkingValue?: string | null
): string {
  const val = String(parkingValue || "").toLowerCase();

  if (/parking|driveway|street|garage|meter|permit|onsite/i.test(val)) {
    return "Parking";
  }
  if (/lockbox|smart\s*lock|key|concierge|reception/i.test(val)) {
    return "Property Access / Keys";
  }
  if (/homepage|hero\s*quote|bottom\s*quote|form/i.test(val)) {
    return "Quote Source";
  }
  if (
    /morning|midday|afternoon|evening|flexible|any\s*time|turnover|check-in|this\s*week|next\s*week|asap|urgent|am|pm|\d{1,2}:\d{2}/i.test(
      val
    )
  ) {
    return "Preferred Time Slot";
  }
  const svc = String(serviceType || "").toLowerCase();
  if (
    /end\s*of\s*lease|bond\s*clean|vacate|house\s*clean|spring|air\s*bnb|airbnb|oven|bbq/i.test(
      svc
    )
  ) {
    return "Preferred Time Slot";
  }
  return "Parking";
}

/**
 * Returns a cleaned customer note or `null` if it's just a placeholder ("None provided", "N/A")
 * or duplicates the property address (e.g. website form copied street address into additional_info).
 */
export function cleanDisplayExtraNote(
  extra?: string | null,
  serviceAddress?: string | null
): string | null {
  const raw = String(extra || "").trim();
  if (!raw) return null;
  if (/^(?:none(?:\s+provided)?|n\/a|nil|-+)$/i.test(raw)) return null;
  if (serviceAddress) {
    const normExtra = raw.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const normAddr = serviceAddress.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (normExtra && normAddr && (normAddr.includes(normExtra) || normExtra === normAddr)) {
      return null;
    }
  }
  return raw;
}

/**
 * Returns `scope.timing` only if it adds new information beyond `preferredDate` and `parking` (time slot).
 */
export function cleanDisplayTiming(
  timing?: string | null,
  preferredDate?: string | null,
  parkingOrSlot?: string | null
): string | null {
  const raw = String(timing || "").trim();
  if (!raw) return null;
  const norm = raw.toLowerCase();
  const hasDateAlready =
    Boolean(preferredDate) && norm.includes(String(preferredDate).trim().toLowerCase());
  const hasSlotAlready =
    Boolean(parkingOrSlot) && norm.includes(String(parkingOrSlot).trim().toLowerCase());
  if (hasDateAlready && hasSlotAlready) return null;
  if (hasDateAlready && !parkingOrSlot && norm === String(preferredDate).trim().toLowerCase()) {
    return null;
  }
  return raw;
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
  let lastKey = "";

  const splitItemList = (raw: string): string[] =>
    raw
      .split(/\s*;\s*|,(?!\s*(?:\d+(?:[-–]\d+)?\s*Bath|Rumpus|Duplex|Patio))/i)
      .map((s) => s.replace(/×/g, "x").trim())
      .filter(Boolean);

  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    // Handle already-imported website leads where front-end add-ons were pipe-separated right after "Items:"
    if (colonIdx === -1) {
      if (lastKey === "items") {
        result.items.push(...splitItemList(part));
      } else {
        leftover.push(part);
      }
      continue;
    }
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (key === "website ref" || key === "ref") {
      lastKey = "ref";
      result.websiteRef = val;
    } else if (
      key === "items" ||
      key === "item" ||
      key === "selected items" ||
      key === "add-ons" ||
      key === "addons"
    ) {
      lastKey = "items";
      result.items.push(...splitItemList(val));
    } else if (key === "floor" || key === "access" || key === "stairs") {
      lastKey = "floor";
      result.floor = val;
      result.floorFeeExGst = extractDollarFee(val);
    } else if (key === "parking") {
      lastKey = "parking";
      result.parking = val;
      result.parkingFeeExGst = extractDollarFee(val);
    } else if (key === "timing" || key === "schedule") {
      lastKey = "timing";
      result.timing = val;
    } else if (key === "extra" || key === "notes" || key === "additional info") {
      lastKey = "extra";
      result.extra = val;
    } else {
      lastKey = "other";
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

export interface ParsedScopeItem {
  qty: number;
  label: string;
  raw: string;
  unitPriceExGst: number | null;
}

export function parseScopeItemEntry(rawItem: string): ParsedScopeItem {
  const cleaned = rawItem.replace(/×/g, "x").trim();
  const qtyMatch = cleaned.match(/^(\d+)\s*x\s+(.+)$/i);
  const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1;
  const label = (qtyMatch ? qtyMatch[2] : cleaned).trim();
  let unitPriceExGst = lookupWebsiteItemPriceExGst(label);

  // If front-end formatted "2x Carpet Steam Refresh ($90)" where $90 is the line total (not per-unit),
  // convert to per-unit price when it matches qty * catalogPrice.
  if (qty > 1 && unitPriceExGst !== null) {
    const labelWithoutPrice = label.replace(/\(\s*\$\d+(?:\.\d{1,2})?\s*\)/g, "").trim();
    const baseCatalogPrice = lookupWebsiteItemPriceExGst(labelWithoutPrice);
    if (
      baseCatalogPrice !== null &&
      Math.abs(unitPriceExGst - baseCatalogPrice * qty) < 0.02
    ) {
      unitPriceExGst = baseCatalogPrice;
    }
  }

  return {
    qty,
    label,
    raw: cleaned,
    unitPriceExGst,
  };
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Builds ATO-compliant itemized line items from the overall total (incl. GST) and parsed scope details.
 *
 * 1. Looks up each item in `scope.items` against the official Squeaky Kleaners website price catalog (Excl. GST).
 * 2. Breaks out every matched item with its exact unit price, quantity, Excl. GST line amount, 10% GST, and Incl. GST total.
 * 3. Breaks out explicit Floor/Access labour and Parking fees as their own line items.
 * 4. If staff adjusted/discounted the total (or minimum call-out / condition multiplier applied), appends a clean
 *    reconciliation line so the itemized table ALWAYS sums to the exact ATO GST total!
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
  const parsedItems = params.scope.items.map(parseScopeItemEntry);
  const matchedItems = parsedItems.filter((it) => it.unitPriceExGst !== null);
  const unmatchedItems = parsedItems.filter((it) => it.unitPriceExGst === null);

  // Path A: We have priced website items from the official catalog!
  if (matchedItems.length > 0 && totalIncl > 0) {
    const rawRows: { title: string; subtitle?: string; qty: string; exGst: number }[] = [];

    for (const it of matchedItems) {
      const unitEx = it.unitPriceExGst as number;
      const lineEx = r2(unitEx * it.qty);
      rawRows.push({
        title: it.label,
        subtitle: it.qty > 1 ? `${it.qty} × A$${unitEx.toFixed(2)} ex. GST` : undefined,
        qty: String(it.qty),
        exGst: lineEx,
      });
    }

    if (floorEx > 0) {
      rawRows.push({
        title: "Floor / Access Labour",
        subtitle: params.scope.floor || undefined,
        qty: "1",
        exGst: r2(floorEx),
      });
    }

    if (parkingEx > 0) {
      rawRows.push({
        title: "Parking Fee",
        subtitle: params.scope.parking || undefined,
        qty: "1",
        exGst: r2(parkingEx),
      });
    }

    const pricedSumEx = r2(rawRows.reduce((acc, r) => acc + r.exGst, 0));
    const diffEx = r2(totalEx - pricedSumEx);

    if (unmatchedItems.length > 0) {
      // Combine any unmatched items into an Additional Scope row if remainder is positive
      if (diffEx > 0.05) {
        rawRows.push({
          title:
            unmatchedItems.length === 1
              ? unmatchedItems[0].label
              : "Additional Service Items",
          subtitle:
            unmatchedItems.length > 1
              ? unmatchedItems.map((u) => u.raw).join(", ")
              : undefined,
          qty: unmatchedItems.length === 1 ? String(unmatchedItems[0].qty) : "1",
          exGst: diffEx,
        });
      }
    } else if (Math.abs(diffEx) > 0.05) {
      // All items matched catalog, but final quote was discounted or adjusted (min callout / condition / custom)
      rawRows.push({
        title:
          diffEx < 0
            ? "Package Discount / Price Adjustment"
            : "Condition / Minimum Call-Out / Scope Adjustment",
        qty: "1",
        exGst: diffEx,
      });
    }

    // Convert rawRows into exact ATO QuoteLineItem[] ensuring the sum matches totalEx / totalGst / totalIncl to the cent
    const finalRows: QuoteLineItem[] = [];
    let runningEx = 0;
    let runningIncl = 0;

    for (let i = 0; i < rawRows.length; i++) {
      const r = rawRows[i];
      const isLast = i === rawRows.length - 1;
      const lineEx = isLast ? r2(totalEx - runningEx) : r2(r.exGst);
      const lineIncl = isLast ? r2(totalIncl - runningIncl) : r2(lineEx * 1.1);
      const lineGst = r2(lineIncl - lineEx);
      runningEx = r2(runningEx + lineEx);
      runningIncl = r2(runningIncl + lineIncl);

      finalRows.push({
        title: r.title,
        subtitle: r.subtitle,
        qty: r.qty,
        unitExGst: lineEx,
        gst: lineGst,
        totalInclGst: lineIncl,
      });
    }

    return finalRows;
  }

  // Path B: Fallback when no catalog items matched (manual lead or custom service)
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
