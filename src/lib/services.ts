export const SERVICE_CATEGORIES = [
  "Junk & Rubbish Removal",
  "End of Lease & Residential",
  "Carpet & Upholstery",
  "Hard Floors & Exterior",
  "Oven & BBQ Cleaning",
  "Commercial & Strata",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export interface OfficialServiceDef {
  id: string;
  category: ServiceCategory;
  name: string;
  description: string;
}

// Exact 23 services from https://squeakykleaners.com.au/get-a-quote/ & /services-2/
export const SQUEAKY_KLEANERS_SERVICES: OfficialServiceDef[] = [
  // 1. End of Lease & Residential
  {
    id: "SVC-001",
    category: "End of Lease & Residential",
    name: "End of Lease Cleaning",
    description: "Checklist-audited bond clean backed by re-clean guarantee.",
  },
  {
    id: "SVC-002",
    category: "End of Lease & Residential",
    name: "House Cleaning",
    description: "Regular or one-off residential home cleaning across Greater Sydney.",
  },
  {
    id: "SVC-003",
    category: "End of Lease & Residential",
    name: "Airbnb Cleaning",
    description: "Fast short-stay turnaround cleaning and linen refresh.",
  },

  // 2. Oven & BBQ Cleaning
  {
    id: "SVC-004",
    category: "Oven & BBQ Cleaning",
    name: "Oven & BBQ Cleaning",
    description: "Deep caustic-free carbon & grease strip for ovens, racks, door glass, fans, cooktops & multi-burner BBQs.",
  },

  // 2. Commercial & Strata
  {
    id: "SVC-005",
    category: "Commercial & Strata",
    name: "Commercial Cleaning",
    description: "Commercial facilities, retail, gyms, schools, and childcare upkeep.",
  },
  {
    id: "SVC-006",
    category: "Commercial & Strata",
    name: "Commercial Kitchen Cleaning",
    description: "Food-safe deep degreasing for hospitality and commercial kitchens.",
  },
  {
    id: "SVC-007",
    category: "Commercial & Strata",
    name: "Office Cleaning",
    description: "Scheduled after-hours or daytime workspace sanitisation.",
  },
  {
    id: "SVC-008",
    category: "Commercial & Strata",
    name: "Strata Cleaning",
    description: "Common areas, lobbies, stairwells, car parks, and bin rooms.",
  },
  {
    id: "SVC-009",
    category: "Commercial & Strata",
    name: "Builders Cleaning",
    description: "Post-renovation and post-construction dust and residue removal.",
  },

  // 3. Carpet & Upholstery
  {
    id: "SVC-010",
    category: "Carpet & Upholstery",
    name: "Carpet Cleaning",
    description: "Hot water steam extraction and stain treatment for carpets.",
  },
  {
    id: "SVC-011",
    category: "Carpet & Upholstery",
    name: "Couch Cleaning Services",
    description: "Deep fabric and leather lounge/sofa steam cleaning.",
  },
  {
    id: "SVC-012",
    category: "Carpet & Upholstery",
    name: "Upholstery Cleaning Services",
    description: "Dining chairs, armchairs, ottomans, and soft furnishings.",
  },
  {
    id: "SVC-013",
    category: "Carpet & Upholstery",
    name: "Mattress Cleaning",
    description: "Dust-mite, odour, and allergen sanitisation for mattresses.",
  },
  {
    id: "SVC-014",
    category: "Carpet & Upholstery",
    name: "Rug Cleaning Services",
    description: "Gentle deep extraction for wool, synthetic, and area rugs.",
  },

  // 4. Hard Floors & Exterior
  {
    id: "SVC-015",
    category: "Hard Floors & Exterior",
    name: "Floor Cleaning",
    description: "Rotary scrubbing and machine cleaning for hard floors.",
  },
  {
    id: "SVC-016",
    category: "Hard Floors & Exterior",
    name: "Floor Stripping & Sealing",
    description: "Old polish removal and protective commercial-grade sealing.",
  },
  {
    id: "SVC-017",
    category: "Hard Floors & Exterior",
    name: "Tile & Grout Cleaning",
    description: "High-pressure rotary tile and grout restoration.",
  },
  {
    id: "SVC-018",
    category: "Hard Floors & Exterior",
    name: "High Pressure Cleaning",
    description: "Exterior pressure washing for driveways, patios, and balconies.",
  },
  {
    id: "SVC-019",
    category: "Hard Floors & Exterior",
    name: "Window Cleaning",
    description: "Streak-free interior and exterior glass, frames, and tracks.",
  },

  // 5. Junk & Rubbish Removal
  {
    id: "SVC-020",
    category: "Junk & Rubbish Removal",
    name: "Rubbish Removal",
    description: "General EPA-sorted rubbish pickup and responsible disposal.",
  },
  {
    id: "SVC-021",
    category: "Junk & Rubbish Removal",
    name: "Household & Furniture Removal",
    description: "Old furniture, whitegoods, and household declutter removal.",
  },
  {
    id: "SVC-022",
    category: "Junk & Rubbish Removal",
    name: "End-of-Lease Rubbish Removal",
    description: "Fast vacate rubbish clearance before final property inspection.",
  },
  {
    id: "SVC-023",
    category: "Junk & Rubbish Removal",
    name: "Green & Garden Waste Removal",
    description: "Branches, clippings, soil, and green yard waste removal.",
  },
  {
    id: "SVC-024",
    category: "Junk & Rubbish Removal",
    name: "Construction & Renovation",
    description: "Post-renovation timber, bricks, plasterboard, and site debris removal.",
  },
];
