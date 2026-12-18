"use client";

import { useState } from "react";
import { Calculator, Check, ChevronDown, Sparkles } from "lucide-react";

interface AddonItem {
  name: string;
  price: number;
}

const AIRBNB_SIZES = [
  { size: "Studio", base: 259 },
  { size: "1 bed, 1 bath", base: 319 },
  { size: "2 bed, 1 bath", base: 409 },
  { size: "2 bed, 2 bath", base: 459 },
  { size: "3 bed, 1 bath", base: 519 },
  { size: "3 bed, 2 bath", base: 549 },
  { size: "4 bed, 2 bath", base: 680 },
  { size: "4 bed, 3 bath", base: 740 },
  { size: "5 bed, 3 bath", base: 820 },
  { size: "5 bed, 4 bath", base: 890 },
  { size: "6 bed, 5 bath", base: 990 },
  { size: "Luxury villa / large home / duplex", base: 1150 },
] as const;

const FULL_EXTENSIVE_ADDONS: AddonItem[] = [
  { name: "Carpet steam clean", price: 99 },
  { name: "Hallway carpet steam clean", price: 45 },
  { name: "Carpet steam cleaning for stairs", price: 55 },
  { name: "Inside fridge general clean", price: 45 },
  { name: "Inside fridge deep clean", price: 65 },
  { name: "Kitchen heavy scrub and grease removal", price: 95 },
  { name: "Heavy duty oven deep clean", price: 79 },
  { name: "Pantry cleaning", price: 40 },
  { name: "Extended kitchen cabinet cleaning", price: 65 },
  { name: "Outdoor kitchen with additional oven", price: 95 },
  { name: "Heavy duty bathroom cleaning", price: 85 },
  { name: "Sticky dust scrub on skirting boards", price: 55 },
  { name: "Double skirting boards", price: 45 },
  { name: "Wall spot cleaning", price: 65 },
  { name: "Wall washing", price: 110 },
  { name: "Ceiling fan cleaning", price: 35 },
  { name: "Air conditioner filter cleaning", price: 40 },
  { name: "Extra room or study", price: 65 },
  { name: "Double storey property", price: 95 },
  { name: "Triple storey property", price: 145 },
  { name: "Walk-in wardrobe", price: 45 },
  { name: "Shoe cabinet", price: 35 },
  { name: "Additional hallway cupboards", price: 40 },
  { name: "Additional furniture cleaning", price: 60 },
  { name: "Outside glass", price: 85 },
  { name: "Interior glass above 2 metres", price: 65 },
  { name: "Mouldy window frame wipe", price: 55 },
  { name: "Inside window fly screens", price: 45 },
  { name: "Blind dusting", price: 45 },
  { name: "Sticky or mouldy blind cleaning", price: 75 },
  { name: "Small balcony heavy duty scrub", price: 65 },
  { name: "Big balcony heavy duty scrub", price: 95 },
  { name: "Balcony glass railing", price: 55 },
  { name: "Flea treatment", price: 120 },
  { name: "Garage sweep & tidy", price: 55 },
];

const STANDARD_ADDONS: AddonItem[] = [
  { name: "Standard carpet cleaning", price: 99 },
  { name: "Outside glass", price: 85 },
  { name: "Outside balcony", price: 65 },
  { name: "Wall spot cleaning", price: 65 },
  { name: "Wall washing", price: 110 },
];

const CONDITIONS = [
  {
    name: "Standard condition",
    mult: 1.0,
    tag: "Base rate",
    desc: "Reasonably clean & well maintained — standard Airbnb turnover clean with dusting, vacuuming, mopping, linen reset and surface cleaning.",
    allowExpand: false,
    addons: STANDARD_ADDONS,
  },
  {
    name: "Excellent condition",
    mult: 0.92,
    tag: "Light wear",
    desc: "Very clean with minimal dirt, grease, dust or marks from a short stay. Only standard guest reset cleaning required.",
    allowExpand: false,
    addons: STANDARD_ADDONS,
  },
  {
    name: "Poor condition",
    mult: 1.25,
    tag: "+25%",
    desc: "Additional cleaning due to noticeable mess, built-up grease, soap scum, mould, wall marks or heavy guest usage.",
    allowExpand: true,
    addons: FULL_EXTENSIVE_ADDONS,
  },
  {
    name: "Extremely poor condition",
    mult: 1.5,
    tag: "+50%",
    desc: "Extensive heavy-duty cleaning due to significant dirt build-up, heavy grease, party/event mess, stubborn stains or neglected areas.",
    allowExpand: true,
    addons: FULL_EXTENSIVE_ADDONS,
  },
] as const;

export function AirbnbQuoteCalculator({
  defaultOpen = false,
}: {
  defaultOpen?: boolean;
}) {
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [basePrice, setBasePrice] = useState<number>(0);
  const [selectedCondName, setSelectedCondName] =
    useState<string>("Standard condition");
  const [selectedAddons, setSelectedAddons] = useState<AddonItem[]>([]);
  const [showAllAddons, setShowAllAddons] = useState(false);
  const [showIncluded, setShowIncluded] = useState(false);
  const [applied, setApplied] = useState(false);

  const cond =
    CONDITIONS.find((c) => c.name === selectedCondName) || CONDITIONS[0];

  const addonsTotal = selectedAddons.reduce((sum, a) => sum + a.price, 0);
  const estimated =
    basePrice > 0 ? Math.round(basePrice * cond.mult) + addonsTotal : 0;

  const visibleAddons =
    !cond.allowExpand || showAllAddons
      ? cond.addons
      : cond.addons.slice(0, 5);

  const toggleAddon = (item: AddonItem) => {
    setSelectedAddons((prev) =>
      prev.some((a) => a.name === item.name)
        ? prev.filter((a) => a.name !== item.name)
        : [...prev, item]
    );
    setApplied(false);
  };

  const applyToLeadForm = () => {
    const detailsEl = document.getElementById(
      "create-lead-details"
    ) as HTMLDetailsElement | null;
    if (detailsEl) detailsEl.open = true;

    const serviceEl = document.getElementById(
      "create-lead-service"
    ) as HTMLSelectElement | null;
    if (serviceEl) {
      const airbnbOption = Array.from(serviceEl.options).find((o) =>
        o.value.toLowerCase().includes("air")
      );
      if (airbnbOption) serviceEl.value = airbnbOption.value;
    }

    const quotedEl = document.getElementById(
      "create-lead-quoted"
    ) as HTMLInputElement | null;
    if (quotedEl && estimated > 0) {
      quotedEl.value = String(estimated);
    }

    const notesEl = document.getElementById(
      "create-lead-notes"
    ) as HTMLTextAreaElement | null;
    if (notesEl) {
      const addonSummary =
        selectedAddons.length > 0
          ? selectedAddons.map((a) => `${a.name} (+$${a.price})`).join(", ")
          : "None";
      notesEl.value = [
        "Service: Airbnb & Short-Stay Cleaning",
        `Size: ${selectedSize || "Not selected"}`,
        `Condition: ${cond.name} (${cond.tag})`,
        `Add-Ons: ${addonSummary}`,
        `Starting Estimate: A$${estimated.toLocaleString("en-AU")} + GST`,
      ].join(" | ");
    }

    setApplied(true);
    detailsEl?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <details
      open={defaultOpen}
      className="bg-white border border-teal-200 rounded-2xl shadow-xs overflow-hidden"
    >
      <summary className="px-5 py-3.5 cursor-pointer flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#032524] bg-teal-50/60 select-none">
        <span className="inline-flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#0a5f5e]" />
          Airbnb &amp; Short-Stay Quote Calculator (Size, Condition &amp; Add-Ons)
        </span>
        <span className="text-xs font-extrabold text-[#0a5f5e] bg-white px-2.5 py-0.5 rounded-full border border-teal-200">
          {estimated > 0
            ? `From A$${estimated.toLocaleString("en-AU")} + GST`
            : "Select size to price"}
        </span>
      </summary>

      <div className="p-5 border-t border-teal-100 space-y-5">
        {/* Step 1: Property Size */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wide text-[#032524]">
            1. How big is the Airbnb property?
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {AIRBNB_SIZES.map((item) => {
              const active = selectedSize === item.size;
              const adj = Math.round(item.base * cond.mult) + addonsTotal;
              return (
                <button
                  key={item.size}
                  type="button"
                  onClick={() => {
                    setSelectedSize(item.size);
                    setBasePrice(item.base);
                    setApplied(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                    active
                      ? "border-[#0a5f5e] bg-[#f2fbf9] text-[#032524] font-bold"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-medium"
                  }`}
                >
                  <span className="truncate">{item.size}</span>
                  <span
                    className={`font-mono shrink-0 ${
                      active ? "text-[#0a5f5e] font-extrabold" : "text-slate-400"
                    }`}
                  >
                    ${active ? adj.toLocaleString("en-AU") : item.base}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Property Condition */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wide text-[#032524]">
            2. Property Condition
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CONDITIONS.map((c) => {
              const active = selectedCondName === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setSelectedCondName(c.name);
                    setSelectedAddons([]);
                    setShowAllAddons(false);
                    setApplied(false);
                  }}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                    active
                      ? "bg-[#032524] border-[#032524] text-white"
                      : "bg-white border-slate-200 text-slate-800 hover:border-[#0a5f5e]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span>{c.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] ${
                        active
                          ? "bg-white/15 text-[#ffd23f]"
                          : "bg-teal-50 text-[#0a5f5e]"
                      }`}
                    >
                      {c.tag}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] leading-relaxed ${
                      active ? "text-slate-200" : "text-slate-500"
                    }`}
                  >
                    {c.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Add-Ons */}
        <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#032524]">
              3. Optional Add-Ons for {cond.name} ({selectedAddons.length}{" "}
              selected)
            </div>
            {selectedAddons.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAddons([]);
                  setApplied(false);
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Clear add-ons
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {visibleAddons.map((addon) => {
              const checked = selectedAddons.some((a) => a.name === addon.name);
              return (
                <label
                  key={addon.name}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer select-none ${
                    checked
                      ? "border-[#0a5f5e] bg-[#f2fbf9] font-semibold text-[#032524]"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAddon(addon)}
                      className="accent-[#0a5f5e] shrink-0"
                    />
                    <span className="truncate">{addon.name}</span>
                  </span>
                  <span className="font-mono text-[#0a5f5e] font-bold shrink-0">
                    +${addon.price}
                  </span>
                </label>
              );
            })}
          </div>

          {cond.allowExpand && cond.addons.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllAddons((v) => !v)}
              className="w-full py-1.5 text-xs font-bold text-[#032524] bg-white border border-dashed border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {showAllAddons
                ? "Show fewer add-ons"
                : `View all add-ons (${cond.addons.length})`}
            </button>
          )}
        </div>

        {/* What's Included Accordion */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowIncluded((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#032524] bg-white hover:bg-slate-50 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0a5f5e]" />
              What&apos;s Included (5-Star Short-Stay Turnover Checklist)
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                showIncluded ? "rotate-180" : ""
              }`}
            />
          </button>
          {showIncluded && (
            <ul className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 text-xs text-slate-600 list-disc space-y-1">
              <li>
                Bedrooms &amp; living areas (hotel-grade bed making &amp; fresh
                linen change, dusting, mirrors, interior glass, furniture wipe
                &amp; floors)
              </li>
              <li>
                Kitchen &amp; dining reset (benchtops, splashbacks,
                sink/tapware, appliance exteriors, stovetop, fridge check &amp;
                dishware reset)
              </li>
              <li>
                Bathrooms &amp; amenities (showers/tubs, toilets, vanities,
                mirrors, towel staging &amp; guest amenity restocking)
              </li>
              <li>
                Entry, balcony &amp; guest readiness (cobwebs, outdoor
                glass/balcony sweep, rubbish removal &amp; post-clean photo
                verification)
              </li>
            </ul>
          )}
        </div>

        {/* Live Price Summary & Apply to Lead Button */}
        <div className="p-4 rounded-xl bg-[#032524] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-teal-200/80 font-semibold">
              Starting Price Estimate
            </div>
            <div className="text-2xl font-extrabold">
              A${estimated.toLocaleString("en-AU")}{" "}
              <span className="text-xs font-normal text-teal-200">+ GST</span>
            </div>
            <div className="text-xs text-teal-100/85 mt-0.5">
              {selectedSize
                ? `${selectedSize} • ${cond.name}${
                    selectedAddons.length > 0
                      ? ` • ${selectedAddons.length} add-on(s)`
                      : ""
                  }`
                : "Select a property size above to calculate quote"}
            </div>
          </div>

          <button
            type="button"
            disabled={!selectedSize}
            onClick={applyToLeadForm}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#ff9f1c] hover:bg-[#f38b00] disabled:opacity-40 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
          >
            {applied ? (
              <>
                <Check className="w-4 h-4" />
                Applied to Create Lead Form
              </>
            ) : (
              "Apply Quote to Create Lead Form"
            )}
          </button>
        </div>
      </div>
    </details>
  );
}
