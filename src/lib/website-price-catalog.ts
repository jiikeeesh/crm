/**
 * Official Squeaky Kleaners Website Quote Calculator Price Catalog (AUD, Excl. GST).
 * Extracted directly from the Squeaky Kleaners website reference folder (`C:\Users\jikes\Downloads\Sk`).
 *
 * Used by `src/lib/quote-scope.ts` to break website lead notes (e.g.,
 * "Items: 1x Standard Bedrooms, 1x Two-Seater Sofa, 1x Armchair or Recliner, 1x Single or King Single Bed")
 * into exact per-item priced rows on Quotation PDFs, Tax Invoice PDFs, Final Job Summary PDFs, and Emails.
 */

export interface WebsiteServiceCategoryGroup {
  category: string;
  items: { name: string; priceExGst: number }[];
}

const CATEGORIZED_WEBSITE_SERVICES: {
  category: string;
  items: Record<string, number>;
}[] = [
  {
    category: "Carpet, Upholstery, Mattress & Rug Cleaning",
    items: {
      "Standard Bedrooms": 30,
      "Study, Rumpus or Extra Room": 30,
      "Lounge / Living Area": 50,
      "Open-Plan Lounge & Dining": 70,
      "Hallway or Stair Run": 20,
      "Two-Seater Sofa": 95,
      "Three-Seater Sofa": 125,
      "Corner or Modular Lounge": 165,
      "Armchair or Recliner": 45,
      "Ottoman or Footstool": 30,
      "Dining or Study Chair": 18,
      "Single or King Single Bed": 75,
      "Double or Queen Bed": 95,
      "King or Super King Bed": 115,
      "Small or Medium Rug": 65,
      "Large or Wool Feature Rug": 95,
    },
  },
  {
    category: "General & Shared Add-Ons",
    items: {
      "Pet Stain & Odour Treatment": 45,
      "Stain-Guard Fabric Protector": 45,
      "Hallway & Staircase Steam": 40,
      "Deodorise & Sanitise": 25,
      "Carpet Steam Cleaning": 45,
      "Balcony Cleaning": 70,
      "Complete Wall Cleaning": 35,
      "Exterior Glass Cleaning": 25,
      "Wall Mark Removal": 25,
    },
  },
  {
    category: "End of Lease, House & Airbnb Packages",
    items: {
      "Studio Apartment": 284,
      "Studio / 1 Bed, 1 Bath Bond Clean": 249,
      "1 Bedroom, 1 Bathroom": 310,
      "2 Bed, 1-2 Bath Bond Clean": 329,
      "2 Bedrooms, 1 Bathroom": 390,
      "2 Bedrooms, 2 Bathrooms": 410,
      "3 Bed, 2 Bath House Bond Clean": 429,
      "3 Bedrooms, 1 Bathroom": 440,
      "3 Bedrooms, 2 Bathrooms": 475,
      "4 Bedrooms, 2 Bathrooms": 540,
      "4 Bedrooms, 3 Bathrooms": 580,
      "5 Bedrooms, 3 Bathrooms": 720,
      "5 Bedrooms, 4 Bathrooms": 750,
      "6 Bedrooms, 5 Bathrooms": 930,
      "Large Residence, Duplex or Prestige Home": 1125,
    },
  },
  {
    category: "End of Lease & Residential Add-Ons",
    items: {
      "Additional Furniture Dust & Wipe": 45,
      "Additional Study or Room": 50,
      "Air-Con Filter Rinse": 30,
      "Alfresco Kitchen & Second Oven": 250,
      "Balcony / Garage Sweep & Wash": 59,
      "Balcony Balustrade Glass": 10,
      "Balcony Patio Scrub": 70,
      "Bathroom Intensive Descale": 100,
      "Blind Dry-Dusting": 15,
      "Carpet Steam Bundle (1-3 Rooms)": 99,
      "Carpet Steam Refresh": 45,
      "Ceiling Fan Blade Detail": 20,
      "Compact Balcony Deep Scrub": 70,
      "Deep Blind Mould & Grease Clean": 25,
      "Double / 90cm Oven Deep Strip": 119,
      "End-of-Lease Flea Spray": 145,
      "Exterior Ground-Reach Windows": 89,
      "Exterior Window Glass": 25,
      "Extra Carpeted Room / Lounge": 35,
      "Extra Kitchen Joinery": 60,
      "Extra Linen & Hall Cupboards": 45,
      "Fridge & Dishwasher Interior": 49,
      "Fridge Deep Sanitise": 90,
      "Fridge Interior Tidy-Clean": 45,
      "Full Wall Wash-Down": 35,
      "Garage Floor Sweep & Clear": 25,
      "Hallway Carpet Steam": 10,
      "High Interior Glass (Over 2m)": 5,
      "Internal Flyscreen Wash": 15,
      "Kitchen Degrease Overhaul": 160,
      "Large Balcony Deep Scrub": 140,
      "Leftover Rubbish Mini Load (1m3)": 99,
      "Oven Heavy-Duty Detail": 180,
      "Pantry Shelf & Wipe-Out": 60,
      "Shoe Cupboard Wipe-Out": 30,
      "Single Oven Deep Carbon Strip": 79,
      "Staircase Carpet Steam": 70,
      "Tacky Skirting Board Scrub": 100,
      "Tall / Double Skirting Clean": 15,
      "Three-Storey Home Allowance": 150,
      "Two-Storey Home Allowance": 100,
      "Venetian / Roller Blinds Detail": 45,
      "Walk-In Robe Detailing": 45,
      "Wall Mark Detailing": 55,
      "Wall Scuff Spot-Clean": 25,
      "Window Frame Mould Treatment": 35,
    },
  },
  {
    category: "Oven & BBQ Cleaning",
    items: {
      "Standard Single Oven": 230,
      "90cm Freestanding Oven": 280,
      "Single Oven with Grill Cavity": 280,
      "Dual-Cavity Range Cooker": 340,
      "Cooktop (4 Burners)": 100,
      "Gas & Electric Cooktop (4 Burners)": 100,
      "Cooktop (5 Burners)": 110,
      "Gas & Electric Cooktop (5 Burners)": 110,
      "Cooktop (6 Burners)": 120,
      "Gas & Electric Cooktop (6 Burners)": 120,
      "Domestic Rangehood": 100,
      "Commercial Canopy Filter": 70,
      "Commercial Canopy & Filter": 70,
      "Small BBQ": 280,
      "Three-Burner BBQ": 300,
      "Four-Burner BBQ": 320,
      "Five-Burner BBQ": 340,
      "Six-Burner BBQ": 370,
      "Oven Heavy-Duty Detail": 180,
      "Kitchen Degrease Overhaul": 160,
      "Alfresco Kitchen & Second Oven": 250,
    },
  },
  {
    category: "Hard Floors, Tiles, Grout, Pressure Washing & Windows",
    items: {
      "Apartment Windows (In & Out)": 129,
      "Bathroom Tile & Grout": 139,
      "Clear Grout Sealing Add-On": 95,
      "Commercial Scrub & Buff": 320,
      "Driveway & Paths Pressure Wash": 169,
      "Exterior House Soft Washing": 249,
      "Floor Scrub (up to 40m2)": 149,
      "Kitchen & Living Tiles (45m2)": 199,
      "Large Floor Scrub (40-100m2)": 249,
      "Pavers, Patio & Brick Wash": 149,
      "Single-Storey House Windows": 189,
      "Stone / Terrazzo Seal": 299,
      "Strip & Seal (up to 35m2)": 269,
      "Strip & Seal (35-80m2)": 449,
      "Tracks & Flyscreens Detailing": 59,
    },
  },
  {
    category: "Commercial & Strata Cleaning",
    items: {
      "Bin Room & Driveway Wash": 140,
      "Canopy & Baffle Filter Strip": 190,
      "Commercial Kitchen Deep Degrease": 290,
      "Commercial Shopfit Handover": 380,
      "Final Handover Sparkle Clean": 420,
      "Initial / Rough Site Clean": 320,
      "Large Floor (30+ desks)": 360,
      "Large Strata Complex (13-45+ units)": 265,
      "Medical / Clinic Sanitisation": 220,
      "Medium Office (11-30 desks)": 240,
      "Non-Slip Kitchen Floor Scrub": 160,
      "Retail / Showroom Clean": 180,
      "Small Office (<=10 desks)": 150,
      "Small Strata Block (<=12 units)": 165,
      "Warehouse / Gym / Venue": 290,
    },
  },
  {
    category: "Junk & Rubbish Removal",
    items: {
      "Cardboard & Boxes Pickup": 69,
      "Commercial / Office Waste": 229,
      "Deceased Estate / Full Room": 249,
      "E-Waste / Fridge / TV": 69,
      "End-of-Lease Clear-Out": 169,
      "Furniture Pickup (2-3 items)": 119,
      "Half Truck (5-6m3)": 369,
      "Kitchen / Bath Strip-Out": 279,
      "Large Yard Clear-Out (5-6m3)": 299,
      "Light Reno Offcuts (1-2m3)": 149,
      "Mattress / Single Sofa": 89,
      "Medium Yard Load (3-4m3)": 189,
      "Mini Load (up to 1m3)": 99,
      "Quarter Truck (2-3m3)": 199,
      "Small Garden Pile (1-2m3)": 99,
    },
  },
];

export const WEBSITE_SERVICE_CATEGORIES: WebsiteServiceCategoryGroup[] =
  CATEGORIZED_WEBSITE_SERVICES.map((group) => ({
    category: group.category,
    items: Object.entries(group.items).map(([name, priceExGst]) => ({
      name,
      priceExGst,
    })),
  }));

const RAW_WEBSITE_ITEM_PRICES_EX_GST: Record<string, number> = Object.assign(
  {},
  ...CATEGORIZED_WEBSITE_SERVICES.map((g) => g.items)
);

function normalizeCatalogKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/\(\s*\$\d+(?:\.\d{1,2})?\s*\/[^)]+\)/g, "") // strip trailing "($70/balcony)" etc.
    .replace(/[–—]/g, "-")
    .replace(/m²/g, "m2")
    .replace(/m³/g, "m3")
    .replace(/&amp;/g, "&")
    .replace(/\band\b/g, "&")
    .replace(/[^a-z0-9&<>+=/-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NORMALIZED_PRICE_MAP = new Map<string, number>();
for (const [k, v] of Object.entries(RAW_WEBSITE_ITEM_PRICES_EX_GST)) {
  NORMALIZED_PRICE_MAP.set(normalizeCatalogKey(k), v);
}

export interface WebsiteServiceCatalogItem {
  name: string;
  priceExGst: number;
}

/**
 * Sorted list of all official Squeaky Kleaners website services & add-ons with Excl. GST pricing.
 * Used by Cleaner Portal ("Add Extra Service") and invoice pickers.
 */
export const WEBSITE_SERVICE_CATALOG: WebsiteServiceCatalogItem[] = Object.entries(
  RAW_WEBSITE_ITEM_PRICES_EX_GST
)
  .map(([name, priceExGst]) => ({ name, priceExGst }))
  .sort((a, b) => a.name.localeCompare(b.name));

/**
 * Looks up the official Squeaky Kleaners Excl. GST unit price (AUD) for a website quote item label.
 * Also supports inline price hints like "Balcony Patio Scrub ($70/balcony)" or "Custom Item ($85)".
 */
export function lookupWebsiteItemPriceExGst(itemLabel: string): number | null {
  const trimmed = itemLabel.trim();
  if (!trimmed) return null;

  // 1. Check inline explicit price hint like "($70/balcony)" or "($45/room)"
  const inlineMatch = trimmed.match(/\(\s*\$(\d+(?:\.\d{1,2})?)(?:\s*\/[^)]+)?\s*\)/);
  if (inlineMatch) {
    const val = Number(inlineMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }

  const norm = normalizeCatalogKey(trimmed);
  const direct = NORMALIZED_PRICE_MAP.get(norm);
  if (direct !== undefined) return direct;

  // 2. Check parenthesized package name like "End of Lease Cleaning (Studio Apartment)"
  const parenMatch = trimmed.match(/\(([^()$]+)\)/);
  if (parenMatch && parenMatch[1]) {
    const innerNorm = normalizeCatalogKey(parenMatch[1]);
    const innerDirect = NORMALIZED_PRICE_MAP.get(innerNorm);
    if (innerDirect !== undefined) return innerDirect;
  }

  // 3. Try singular/plural fallback (e.g. "Standard Bedroom" vs "Standard Bedrooms")
  if (norm.endsWith("s")) {
    const singular = NORMALIZED_PRICE_MAP.get(norm.slice(0, -1));
    if (singular !== undefined) return singular;
  } else {
    const plural = NORMALIZED_PRICE_MAP.get(`${norm}s`);
    if (plural !== undefined) return plural;
  }

  return null;
}
