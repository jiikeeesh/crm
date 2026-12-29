/**
 * Official Service-Specific Terms & Conditions for Squeaky Kleaners Pty Ltd.
 * Extracted directly from the Squeaky Kleaners website reference folder (services.txt / term.txt).
 *
 * Automatically matched by service type on every Quotation PDF, Paid Tax Invoice PDF,
 * Final Job Summary Tax Invoice PDF, and Quote Email!
 */

export type ServiceTermsKey =
  | "eol"
  | "house"
  | "airbnb"
  | "carpet"
  | "oven"
  | "floor"
  | "commercial"
  | "junk"
  | "general";

export interface ServiceTermsSection {
  heading: string;
  body: string;
}

export interface ServiceTermsBundle {
  key: ServiceTermsKey;
  title: string;
  link: string;
  sections: ServiceTermsSection[];
}

export const SERVICE_TERMS_BY_KEY: Record<ServiceTermsKey, ServiceTermsBundle> = {
  "general": {
    "key": "general",
    "title": "General Booking Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/",
    "sections": [
      {
        "heading": "3. Quotations, Estimates & Client Disclosure Obligations",
        "body": "3.1. Initial Estimates Only: All prices displayed on Our website rate cards, interactive calculators, social media, or provided over the telephone, SMS, or email prior to physical inspection are initial estimates only, calculated strictly on the information supplied by You. 3.2. Duty of Accurate Disclosure: You warrant that all details provided at the time of quotation are complete and accurate, including: - Property type (unit, apartment, townhouse, single-storey house, multi-storey house, office, warehouse, or retail premises); - Exact count and dimensions of bedrooms, bathrooms, en-suites, toilets, living areas, studies, balconies, laundries, and garages; - Actual condition of the Premises (including heavy grease, baked-on oven carbon, mould, pet hair/urine, nicotine staining, builders' dust, or hoarding/squalor conditions); - Access constraints (stairs vs. working lift, floor level, visitor/loading parking distance, security fobs, and agency key collection requirements); and - Accurate cubic volume, weight, and item list for any Junk & Rubbish Removal booking. 3.3. Photographs Supplied by Client: Photographs or videos sent by You via SMS or email assist in preparing an initial estimate, but do not prevent Our team from reassessing the Premises on arrival where hidden grime, odours, structural wear, or additional items are discovered. 3.4. Quote Validity: Written quotations remain valid for 14 calendar days from the date of issue unless withdrawn earlier due to peak seasonal demand or revised site details."
      },
      {
        "heading": "4. On-Site Inspection & Right to Revise Scope or Price",
        "body": "4.1. Pre-Start Walkthrough: Upon arrival at the Premises, Our team leader will conduct a visual walkthrough to verify that the site condition, property size, oven condition, access, and rubbish volume match the booked quotation. 4.2. Grounds for Price Adjustment: We reserve the right to revise the quoted price or estimated hours prior to commencing work where on-site conditions differ materially from the booking details, including where: - Additional bedrooms, bathrooms, living spaces, hallways, staircases, balconies, or rooms exceeding standard dimensions (Section 8) are present; - Excessive soiling, heavy grease, soap-scum build-up, pet contamination, or heavy stains require additional labour hours, multiple chemical passes, or specialist machinery; - The oven contains heavy, baked-on carbon requiring door/panel dismantling and extended labour hours (Section 9); - Undisclosed flights of stairs, restricted parking, or long hose/equipment carry distances exist (Section 6); or - The volume or weight of junk and rubbish exceeds the booked load tier (Section 15). 4.3. Client Election: Where a price or scope variation is required, Our technician will explain the adjusted price before performing the additional work. You may either: - Approve the revised quote (in writing or via SMS/email confirmation) so Our team can complete the full job; or - Decline the additional work, in which case Our team will complete only the originally quoted scope/hours (with no re-clean warranty applying to unbooked or declined items). 4.4. If the Premises are in an extreme squalor, biohazard, or safety condition that renders the booked scope impossible to perform safely, We reserve the right to decline or terminate the job on-site, retaining the upfront deposit to cover dispatch and crew mobilisation costs."
      },
      {
        "heading": "5. Upfront Deposit, Payment Terms & Unattended Properties",
        "body": "5.1. Mandatory Upfront Deposit: Squeaky Kleaners Pty Ltd requires an upfront deposit beforehand on all residential, end-of-lease, floor-care, and rubbish removal bookings to confirm Your appointment, lock in Your preferred date and arrival window, and allocate a dedicated dispatch team. No booking is guaranteed or scheduled into Our dispatch calendar until the required deposit has cleared. 5.2. Balance Payment Upon Completion: Unless alternative commercial credit terms have been approved in writing, the remaining balance of the invoice is due and payable immediately upon completion of the Services and prior to Our crew departing the Premises. Accepted payment methods are Visa, Mastercard, EFTPOS, or cleared instant bank transfer (PayID / OSKO). 5.3. Unattended & Vacant End-of-Lease Properties: Where You will not be physically present at the Premises upon completion (including vacated rental properties accessed via lockbox, building concierge, or real estate agency keys), 100% of the remaining balance must be paid in full prior to final sign-off and key return. Squeaky Kleaners reserves the right to hold agency keys securely until cleared funds are received. 5.4. On-Site Approved Extras: Any additional services, stain treatments, heavy oven restoration, extra rooms, or additional rubbish volume approved by You during the job must be paid together with the final balance upon completion. 5.5. Commercial & Strata Credit Accounts: Approved commercial, strata, and real estate agency clients with formal account terms must pay all tax invoices within 14 calendar days of the invoice date. If an account becomes overdue, We reserve the right to suspend ongoing scheduled services, charge interest on overdue balances at 10% per annum calculated daily, and recover all reasonable debt-collection agency and legal costs incurred. 5.6. GST Disclosure: All commercial, strata, and published rate-card prices are stated excluding 10% Australian Goods & Services Tax (+ GST) unless expressly marked as GST-inclusive. Your written quote and official Australian Tax Invoice will clearly itemise the GST component."
      },
      {
        "heading": "6. Property Access, Parking, Active Utilities & Stair-Carry Labour",
        "body": "6.1. Arrival Window: Due to Greater Sydney traffic conditions and variations in preceding jobs, all scheduled arrival times are subject to a ±30-minute arrival window. Our dispatch coordinator or technician will contact You by phone or SMS if traffic causes a delay beyond this window. 6.2. Access & Waiting Time Fee: You must ensure Our crew has immediate, unobstructed entry to the Premises at the scheduled start time (including working keys, lockbox codes, security swipe cards, and lift bookings). If Our team is delayed from entering the Premises for more than 20 minutes due to missing keys, incorrect codes, or client absence, a waiting fee of $45 + GST per 30-minute block applies. If access cannot be gained within 45 minutes, the visit will be treated as a failed-access cancellation under Section 7.3. 6.3. Real Estate Key Collection & Return: Where You request Our team to collect and/or return keys from a local real estate agency, the agency must be located within 5 km of the Premises and keys must be ready at the agreed time. Key collection/return outside a 5 km radius or involving waiting delays may attract a starting price of $35 + GST courier/travel surcharge depending on distance. 6.4. Mandatory Active Utilities: You must ensure that active electricity and running hot and cold water are connected and operational at the Premises throughout the entire service window. Our commercial hot-water steam extractors, rotary floor scrubbers, and pressure washers cannot function without power and water. If utilities are disconnected upon Our arrival, Our crew cannot perform the Services and the booking will be cancelled with forfeiture of Your upfront deposit. 6.5. Vehicle Parking: You must provide legal, safe parking for Our service van or vehicle within 30 metres of the main entrance or loading dock. Where free on-site or street parking is unavailable, any council parking meter fees, commercial carpark charges, or loading-dock fees incurred will be added to Your invoice. 6.6. Stair-Carry Labour Surcharges: Ground-floor properties and apartment buildings with a working passenger or goods lift capable of accommodating Our commercial machinery attract no stair-access surcharge. Where technicians must manually carry heavy extraction machines, floor buffers, or rubbish loads via stairs due to the absence of a working lift: - 1 to 2 flights of stairs: An additional $50 to $70 + GST manual-carry labour fee applies; - 3 or more flights of stairs: An additional $80 to $120 + GST manual-carry labour fee applies, or We may decline service on SafeWork NSW manual-handling safety grounds if stair access was not disclosed at booking."
      },
      {
        "heading": "7. Cancellations, Rescheduling & Failed-Access Policy",
        "body": "7.1. Notice More Than 48 Hours Before Service: You may reschedule once or cancel Your booking free of administrative penalty by notifying Us in writing (info@squeakykleaners.com.au or SMS to 0420 141 070) at least 48 hours prior to the scheduled start time. If You cancel more than 48 hours ahead, Your upfront deposit will be refunded (less any non-refundable third-party merchant/card processing fee) or held as a credit for up to 6 months. 7.2. Notice Between 24 and 48 Hours Before Service: Because Our dispatch schedule reserves dedicated technicians and vehicles exclusively for Your booking, cancellations or reschedules made between 24 and 48 hours before the scheduled arrival time incur a $80 + GST administrative and scheduling-loss fee, deducted from Your upfront deposit. 7.3. Less Than 24 Hours' Notice, Same-Day Cancellations & Failed Access: Cancellations or reschedules requested with less than 24 hours' notice, same-day cancellations, client no-shows, or failed-access events (including locked doors, missing keys, or disconnected electricity/water) represent a direct loss of allocated crew wages and vehicle dispatch capacity. In such cases, Your upfront deposit is forfeited in full (or a minimum $100 + GST call-out fee applies where no deposit was yet processed). 7.4. Limit on Rescheduling: Each booking permits one (1) customer-initiated reschedule with at least 48 hours' notice, subject to crew availability. Subsequent reschedule requests may be treated as a cancellation under Section 7.2 or 7.3. 7.5. Rescheduling by Squeaky Kleaners: In the rare event that severe weather, vehicle breakdown, technician illness, or safety hazards prevent Us from attending at the scheduled time, We will notify You as soon as possible and offer priority rescheduling or a 100% refund of Your upfront deposit without penalty."
      }
    ]
  },
  "junk": {
    "key": "junk",
    "title": "Junk & Rubbish Removal Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/#tc-15",
    "sections": [
      {
        "heading": "15. Junk & Rubbish Removal Terms (5th Main Service)",
        "body": "15.1. Volume & Weight-Based Pricing: Junk and rubbish removal quotes are determined by cubic volume loaded into Our vehicle, item weight, manual-handling/stair difficulty, and NSW EPA licensed waste transfer station tipping fees. Our team will confirm the final volume tier and exact price on-site before loading commences. 15.2. Prohibited Hazardous & Restricted Waste: In strict compliance with SafeWork NSW and NSW Environment Protection Authority (EPA) regulations, Squeaky Kleaners will not collect, handle, or transport prohibited or hazardous materials, including: - Asbestos, fibro sheeting, or suspected asbestos-containing materials; - Wet paint, thinners, solvents, oils, fuels, pesticides, pool chemicals, or unidentified liquids; - Pressurised gas cylinders, LPG bottles, or fire extinguishers; - Car, motorcycle, or truck tyres, and lead-acid vehicle batteries; - Medical, clinical, pharmaceutical, or biological waste; or - Explosive, flammable, or radioactive materials. If prohibited hazardous items are concealed inside bags or boxes, You remain legally and financially liable for all EPA fines, decontamination costs, and special disposal fees. 15.3. Warranty of Title & Irreversible Disposal: You warrant and represent that You are the sole legal owner of, or hold documented legal authority from the property owner or deceased estate executor to dispose of, all goods presented for removal. Once items are loaded into Our vehicle, they are transported immediately for sorting, recycling, or landfill disposal and cannot be recovered or returned. You agree to indemnify Squeaky Kleaners Pty Ltd against any claim, demand, or loss brought by any third party claiming ownership of removed items."
      },
      {
        "heading": "Booking, Access & GST",
        "body": "Our team confirms final cubic volume and exact price on-site before loading begins. All rates are plus 10% GST with an official tax invoice supplied."
      }
    ]
  },
  "eol": {
    "key": "eol",
    "title": "End of Lease Cleaning Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/?tc=end-of-lease-cleaning",
    "sections": [
      {
        "heading": "1. Definitions, Acceptance & Quotes",
        "body": "1.1. These End of Lease Cleaning Terms & Conditions incorporate the definitions, formation of contract, disclosure duties, quote validity (14 calendar days), and on-site price/scope revision rules of the main Squeaky Kleaners Pty Ltd Terms & Conditions (published checklist: squeakykleaners.com.au/full-checklist/ ). 1.2. Client-supplied photos assist initial estimates only. If on-site conditions, room counts, soiling, or safety/biohazard hazards differ materially from the booking, We may revise the quote before starting or decline/terminate unsafe jobs while retaining the upfront deposit for dispatch and mobilisation."
      },
      {
        "heading": "2. Vacant Property & Preparation Rules",
        "body": "2.1. End-of-lease and vacate cleans require the Premises to be completely cleared of furniture, boxes, personal belongings, and rubbish prior to arrival (unless Junk & Rubbish Removal is booked for the same appointment). Obstructions limit cleaning to accessible areas, and any return visit incurs a separate dispatch charge."
      },
      {
        "heading": "3. Deposits, Unattended Keys & Balances",
        "body": "3.1. An upfront deposit is required beforehand to confirm and schedule Your booking. Remaining balances (including approved on-site extras) are due immediately upon completion via Visa, Mastercard, EFTPOS, or PayID/OSKO. 3.2. For unattended or vacant end-of-lease properties accessed via lockbox, concierge, or agency keys, 100% of the remaining balance must be paid before final sign-off and key return; We may hold agency keys securely until cleared funds are received. Approved commercial/real estate accounts follow 14-day terms with 10% p.a. daily interest on overdue balances, plus GST disclosure as applicable."
      },
      {
        "heading": "4. Access, Utilities & Stair-Carry",
        "body": "4.1. Arrival times carry a ±30-minute window. Waiting beyond 20 minutes attracts $45 + GST per 30 minutes; failed access at 45 minutes is treated as a cancellation under Section 5. Local agency key collection/return within 5 km is subject to readiness; outside 5 km or with delays may start at $35 + GST. 4.2. Active electricity and running hot/cold water must remain connected throughout service, or the booking is cancelled with forfeiture of the upfront deposit. Legal parking must be within 30 m (council/meter/dock fees added to invoice). Where no suitable lift exists, stair-carry surcharges of $50–$70 + GST (1–2 flights) or $80–$120 + GST (3+ flights) apply."
      },
      {
        "heading": "5. Cancellations & Rescheduling",
        "body": "5.1. Notice >48 hours before start (via info@squeakykleaners.com.au or SMS to 0420 141 070): free cancellation/refund (less non-refundable merchant/card fees) or credit up to 6 months; one (1) reschedule permitted. 5.2. Notice 24–48 hours: $80 + GST fee deducted from deposit. Under 24 hours, same-day, no-show, or failed access: deposit forfeited (or minimum $100 + GST call-out fee if unpaid). Company-initiated rescheduling carries priority rebooking or 100% deposit refund."
      },
      {
        "heading": "6. Room Sizes, Checklists & Fair Wear",
        "body": "6.1. Per-room pricing applies to standard rooms up to 3m × 3m (9 m²). Exclusions from standard flat rates include full wall washing, slat-by-slat blind washing, exterior upper-storey windows/flyscreens above 2.4 m, exterior pressure washing, heavy oven dismantling, and junk removal. 6.2. Consistent with NSW Fair Trading standards, fair wear and tear and permanent defects are excluded from cleaning scope and guarantees."
      },
      {
        "heading": "7. Oven Cleaning Policy",
        "body": "7.1. Standard domestic oven cleaning (cavity, glass door, racks, grill/drip trays) is included in standard End of Lease packages. Heavy, baked-on carbon requiring door/panel dismantling or fan-baffle removal requires a separate on-site quote and approval; if declined, standard surface cleaning applies and heavy carbon is noted as an exclusion."
      },
      {
        "heading": "8. 72-Hour Free Re-Clean Guarantee",
        "body": "8.1. Eligible End of Lease bookings include one (1) complimentary re-clean visit within 72 hours (3 calendar days) of completion for covered checklist items, subject to full payment, written notice to info@squeakykleaners.com.au, and the official written exit-inspection report plus photos. 8.2. The guarantee is void if notified after 72 hours, if any third party enters/occupies/works on-site after departure, if utilities are disconnected, or if claims involve fair wear and tear, unbooked extras, declined heavy oven work, or non-cleaning bond deductions."
      },
      {
        "heading": "9. Optional Add-Ons (Carpet, Floors & Junk)",
        "body": "9.1. Optional carpet/upholstery/mattress/rug steam cleaning does not guarantee 100% stain or odour removal, drying times (typically 4–6 hours) are estimates, and prior DIY chemicals or delicate fibres carry exclusion/risk terms. 9.2. Hard-floor sealers require curing restrictions; tile/grout and pressure washing cannot fix structural defects. Junk removal is volume/weight-priced, excludes EPA/SafeWork hazardous waste, and is irreversible once loaded."
      },
      {
        "heading": "10. Inspection, Damage & Liability",
        "body": "10.1. Joint final walkthroughs are strongly required when present; unattended jobs use supervisor checklist audits and timestamped photos. Pre-existing defects are excluded; accidental damage must be reported in writing with photos within 24 hours. 10.2. Coverage is supported by $10,000,000 Public Liability Insurance. Consequential loss is excluded to the extent permitted by law, and non-household ACL liability is subject to statutory caps (Section 64A)."
      },
      {
        "heading": "11. Safety, Privacy, Disputes & Law",
        "body": "11.1. SafeWork NSW limits (including 2.4 m ladder caps), bystander safety, zero-tolerance conduct (with full fee/deposit retained upon termination for abuse/hazards), Privacy Act 1988 (Cth) photography/privacy rules ( /privacy-policy/ ), good-faith dispute resolution and chargeback liability, subcontracting, force majeure, IP, ACL statutory notices, and New South Wales governing law apply as set out in the main Terms & Conditions."
      }
    ]
  },
  "house": {
    "key": "house",
    "title": "House Cleaning Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/?tc=house-cleaning",
    "sections": [
      {
        "heading": "1. Definitions, Acceptance & Quotes",
        "body": "1.1. These House Cleaning Terms & Conditions incorporate the definitions, acceptance rules, disclosure obligations, 14-day quote validity, and on-site scope/price revision rules of the main Squeaky Kleaners Pty Ltd Terms & Conditions ( squeakykleaners.com.au/full-checklist/ ). 1.2. On-site variations (extra rooms, heavy soiling, stairs, parking, or safety/biohazard conditions) follow the approval/decline and deposit-retention provisions of the main agreement."
      },
      {
        "heading": "2. Occupied Home Prep & Furniture",
        "body": "2.1. Before arrival, please clear floors, benchtops, sinks, and desks of loose clutter, dishes, clothing, toys, cash, jewellery, and fragile or sentimental items. 2.2. Technicians move only light, easily movable items (such as dining chairs, small coffee tables, and lightweight rugs) where safe. Heavy or bulky items—including beds, mattresses, wardrobes, tallboys, sofas, entertainment units, fridges, washers, dryers, and fragile electronics—are not moved; We clean around and beneath accessible edges only."
      },
      {
        "heading": "3. Deposits, Payments & Balances",
        "body": "3.1. An upfront deposit is required beforehand to confirm and schedule Your booking. The balance (plus approved on-site extras) is due upon completion via Visa, Mastercard, EFTPOS, or PayID/OSKO. GST disclosure applies as set out in the main agreement."
      },
      {
        "heading": "4. Access, Utilities & Stair-Carry",
        "body": "4.1. Arrival times carry a ±30-minute window. Waiting over 20 minutes incurs $45 + GST per 30 minutes; failed access at 45 minutes triggers Section 5. Active electricity and running hot/cold water must remain connected throughout service (or the booking is cancelled with deposit forfeiture). Parking within 30 m (or applicable fees) and stair-carry charges ($50–$70 + GST for 1–2 flights; $80–$120 + GST for 3+ flights without a suitable lift) apply as stated in the main terms."
      },
      {
        "heading": "5. Cancellations & Rescheduling",
        "body": "5.1. Notice >48 hours before service (info@squeakykleaners.com.au or SMS to 0420 141 070): free cancellation/refund (less non-refundable merchant/card fees) or credit up to 6 months; one (1) reschedule permitted. 5.2. Notice 24–48 hours: $80 + GST deducted from deposit. Under 24 hours, same-day, no-show, or failed access: deposit forfeited (or minimum $100 + GST call-out fee if unpaid). Company-initiated rescheduling carries priority rebooking or 100% deposit refund."
      },
      {
        "heading": "6. Room Sizes, Checklists & Fair Wear",
        "body": "6.1. Per-room pricing covers standard rooms up to 3m × 3m (9 m²). Standard exclusions (full wall washing, slat-by-slat blind cleaning, exterior upper-storey windows/flyscreens above 2.4 m, exterior pressure washing, heavy oven dismantling, junk removal, and fair wear and tear) apply."
      },
      {
        "heading": "7. Oven Cleaning Policy",
        "body": "7.1. Standard domestic oven cleaning is included in House Deep Cleaning packages where specified. Heavy, baked-on carbon requiring dismantling or extra restoration hours requires a separate on-site quote and approval."
      },
      {
        "heading": "8. Optional Add-Ons & Re-Clean Scope",
        "body": "8.1. The 72-Hour Free Re-Clean Guarantee applies specifically to eligible End of Lease bookings under the main agreement; for House Cleaning, any visible checklist concern should be raised during the final walkthrough or in good faith directly with Us. 8.2. Optional steam cleaning, hard-floor sealing/pressure washing, and junk removal remain subject to the stain/drying/curing/EPA exclusions in the main Terms & Conditions."
      },
      {
        "heading": "9. Inspection, Damage & Liability",
        "body": "9.1. Joint final walkthroughs are strongly required when present; unattended sign-off uses supervisor audits and timestamped photos. Pre-existing defects are excluded; accidental damage must be reported in writing with photos within 24 hours. 9.2. Supported by $10,000,000 Public Liability Insurance; consequential loss exclusions and ACL statutory caps apply as set out in the main agreement."
      },
      {
        "heading": "10. Safety, Privacy, Disputes & Law",
        "body": "10.1. SafeWork NSW limits (2.4 m ladder cap), keeping children, pets, elderly persons, and visitors clear of active equipment/wet floors, zero-tolerance conduct, Privacy Act 1988 (Cth) rules ( /privacy-policy/ ), dispute/chargeback terms, subcontracting, force majeure, IP, ACL notices, and New South Wales governing law apply as stated in the main Terms & Conditions."
      }
    ]
  },
  "airbnb": {
    "key": "airbnb",
    "title": "Airbnb Cleaning Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/?tc=airbnb-cleaning",
    "sections": [
      {
        "heading": "1. Definitions, Acceptance & Quotes",
        "body": "1.1. These Airbnb Cleaning Terms & Conditions incorporate the definitions, acceptance rules, accurate disclosure duties, 14-day quote validity, and on-site scope/price revision rules of the main Squeaky Kleaners Pty Ltd Terms & Conditions (published checklist: squeakykleaners.com.au/full-checklist/ ). 1.2. Heavy soiling, biohazards, or undisclosed room counts/dimensions may trigger revised pricing prior to work or termination on-site with deposit retention as stated in the main agreement."
      },
      {
        "heading": "2. Turnover Access, Keys & Utilities",
        "body": "2.1. Hosts must provide working keys, lockbox/smart-lock codes, swipe cards, and lift bookings at the scheduled start (±30-minute arrival window). Waiting over 20 minutes incurs $45 + GST per 30 minutes; failed access at 45 minutes is treated as a cancellation under Section 4. Agency/key collection rules, parking fees, and stair-carry surcharges ($50–$70 + GST for 1–2 flights; $80–$120 + GST for 3+ flights without a suitable lift) apply. 2.2. Active electricity and running hot/cold water must remain connected throughout service, or the booking is cancelled with forfeiture of the upfront deposit."
      },
      {
        "heading": "3. Deposits, Unattended Sign-Off & Billing",
        "body": "3.1. An upfront deposit is required beforehand to confirm and schedule bookings. Remaining balances (and approved extras) are due upon completion via Visa, Mastercard, EFTPOS, or PayID/OSKO; unattended turn-overs use supervisor checklist audits and timestamped completion photos. 3.2. Approved commercial/agency credit accounts follow 14-day payment terms with 10% p.a. daily interest on overdue balances, plus GST disclosure as set out in the main agreement."
      },
      {
        "heading": "4. Cancellations & Rescheduling",
        "body": "4.1. Notice >48 hours before service (info@squeakykleaners.com.au or SMS to 0420 141 070): free cancellation/refund (less non-refundable merchant/card fees) or credit up to 6 months; one (1) reschedule permitted. 4.2. Notice 24–48 hours: $80 + GST deducted from deposit. Under 24 hours, same-day, no-show, or failed access: deposit forfeited (or minimum $100 + GST call-out fee if unpaid). Company-initiated rescheduling carries priority rebooking or 100% deposit refund."
      },
      {
        "heading": "5. Guest Clutter, Valuables & Scope",
        "body": "5.1. Occupied/post-guest properties should be cleared of loose clutter, dishes, clothing, cash, jewellery, and fragile/sentimental items prior to arrival. Only light movable items are shifted; heavy/bulky furniture and electronics are not moved. 5.2. Standard room caps (3m × 3m), Published Checklist boundaries, excluded tasks, and fair wear and tear apply."
      },
      {
        "heading": "6. Oven, Steam, Floors & Junk Rules",
        "body": "6.1. Heavy baked-on oven carbon requiring dismantling requires a separate on-site quote and approval. Optional steam cleaning (no 100% stain/odour guarantee; drying times are estimates), hard-floor curing periods, and EPA-compliant junk removal rules apply as stated in the main Terms & Conditions."
      },
      {
        "heading": "7. Guarantee Boundaries & Damage",
        "body": "7.1. The 72-Hour Free Re-Clean Guarantee applies only to eligible End of Lease bookings under the main agreement, not routine short-stay turnovers. 7.2. Pre-existing defects are excluded; accidental damage must be reported in writing with photos within 24 hours. Coverage is backed by $10,000,000 Public Liability Insurance, with consequential loss exclusions and ACL statutory caps (Section 64A)."
      },
      {
        "heading": "8. Safety, Privacy, Disputes & Law",
        "body": "8.1. SafeWork NSW limits (2.4 m ladder cap), bystander safety, zero-tolerance conduct, Privacy Act 1988 (Cth) rules ( /privacy-policy/ ), good-faith dispute resolution and chargeback liability, subcontracting, force majeure, IP, ACL notices, and New South Wales governing law apply as set out in the main Terms & Conditions."
      }
    ]
  },
  "carpet": {
    "key": "carpet",
    "title": "Carpet & Upholstery Steam Cleaning Terms",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/#tc-11",
    "sections": [
      {
        "heading": "11. Carpet, Upholstery, Mattress & Rug Steam Cleaning",
        "body": "11.1. No Guarantee of 100% Stain or Odour Removal: Our technicians utilise commercial truck-mount and portable hot-water extraction units (up to 110°C) and bio-enzyme preconditioners that remove up to 99% of everyday soil and stains. However, complete removal of all stains, marks, pet urine, or odours cannot be guaranteed. Permanent dye transfers, bleach discolouration, rust, ink, wine, food dyes, or pet contamination that has penetrated carpet underlay, subflooring, or upholstery foam may remain visible or emit residual odour after cleaning. Full service fees remain payable for the professional treatment performed regardless of permanent stain outcomes. 11.2. Prior DIY & Third-Party Chemical Interference: Squeaky Kleaners is not liable for colour loss, dye bleed, cellulosic browning, fibre distortion, or set stains resulting from supermarket stain removers, bleach, optical brighteners, or prior cleaning performed by You or a third party before Our attendance. 11.3. Estimated Drying Times: Quoted drying times (typically 4 to 6 hours) are estimates only and are not guaranteed. Actual drying time varies based on carpet pile thickness, fabric weave, level of soiling, ambient temperature, humidity, and airflow. You must maintain adequate ventilation (opening windows or running air conditioning/fans) and prevent foot traffic or furniture replacement on damp surfaces until fully dry. 11.4. Delicate & Specialty Fibres: Natural or sensitive fibres—including viscose, art silk, jute, sisal, coir, Haitian cotton, velvet, and unbacked rugs—carry a high risk of shrinkage, water-marking, or browning under hot-water extraction. You must disclose delicate or manufacturer-restricted fabrics prior to booking. We reserve the right to switch to low-moisture encapsulation or decline service where wet cleaning poses a risk of fibre damage."
      },
      {
        "heading": "On-Site Confirmation & GST",
        "body": "Final room counts, heavy stain treatments, and floor/parking access are confirmed before steam extraction begins. All rates are plus 10% GST."
      }
    ]
  },
  "floor": {
    "key": "floor",
    "title": "Hard Floors, Tile & Exterior Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/#tc-12",
    "sections": [
      {
        "heading": "12. Hard Floor Restoration, Tile & Grout & Exterior Pressure Cleaning",
        "body": "12.1. Sealer Curing Period: Polymer floor sealers, acrylic finishes, and penetrating grout sealers require 2 to 4 hours (or up to 12 hours in high humidity) of complete foot-traffic restriction to cure properly. Squeaky Kleaners is not responsible for footprints, scuff marks, water spots, or finish defects caused by anyone walking on freshly sealed floors prior to full curing. 12.2. Existing Surface & Grout Defects: Tile and grout hydro-cleaning, vinyl stripping, and high-pressure concrete/driveway washing remove surface contaminants and embedded grime, but cannot repair cracked tiles, hollow/drummy tiles, missing grout, deteriorated silicone joints, efflorescence rising from sub-slab moisture, or flaking paint. 12.3. External Water Supply: High-pressure exterior cleaning requires access to a functioning external mains water tap providing standard Sydney residential water pressure."
      },
      {
        "heading": "On-Site Confirmation & GST",
        "body": "Total square metre area and sealer condition are confirmed on-site prior to work. All rates are plus 10% GST."
      }
    ]
  },
  "oven": {
    "key": "oven",
    "title": "Oven & BBQ Cleaning Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/#tc-9",
    "sections": [
      {
        "heading": "9. Oven Cleaning Policy (Standard Included vs. Heavy Duty Quote)",
        "body": "9.1. Included Kitchen & Standard Oven Cleaning: Our standard End of Lease and House Deep Cleaning packages include general kitchen cleaning (degreasing and wiping benchtops, splashbacks, sink basin, tapware, stovetop, rangehood exterior/mesh filters, and cupboard interiors/exteriors) together with standard domestic oven cleaning (cleaning the standard interior oven cavity, interior/exterior glass door, wire racks, and grill/drip trays). 9.2. Heavy Duty Oven Detailing Excluded from Flat Rates: Heavy, neglected, or baked-on carbonised grease build-up that requires dismantling oven doors, separating double/triple glass panels, removing fan baffles, or dedicating extended restoration labour hours is strictly excluded from standard flat-rate quotes. 9.3. On-Site Inspection & Custom Quote Procedure: If Our technicians inspect the oven upon arrival and determine that heavy oven detailing is required, We will notify You immediately and provide an on-site additional quotation reflecting the extra hours and specialist decarbonising products required. Heavy oven restoration will only be performed if You approve the additional quote; if declined, Our team will perform a standard surface clean within the booked package scope, and heavy carbon build-up will be noted as an exclusion on Your handover report."
      },
      {
        "heading": "Safe Preparation & GST",
        "body": "Please ensure appliances are completely cool prior to arrival and disclose any pre-existing faults or loose seals. All rates are plus 10% GST."
      }
    ]
  },
  "commercial": {
    "key": "commercial",
    "title": "Commercial & Strata Cleaning Terms & Conditions",
    "link": "https://squeakykleaners.com.au/terms-and-conditions/#tc-13",
    "sections": [
      {
        "heading": "13. Commercial & Strata Cleaning Contracts",
        "body": "13.1. Site Scope & WHS Compliance: Recurring and one-off commercial, office, medical, retail, and strata cleaning services are governed by the agreed site schedule, Safe Work Method Statements (SWMS), and colour-coded microfibre hygiene protocols. Commercial kitchen canopy, exhaust ducting, and deep fryer decarbonising are excluded unless contracted separately in writing. 13.2. Consumables & Keys: Unless contracted to supply washroom paper and soap consumables, the client must maintain adequate stock on-site. Security keys, alarm codes, and swipe passes provided to Squeaky Kleaners are logged under strict chain-of-custody controls. 13.3. Contract Termination Notice: Unless governed by a fixed-term commercial tender contract specifying a longer term, ongoing weekly, fortnightly, or monthly commercial and strata cleaning services may be terminated by either party upon giving 30 calendar days' written notice."
      },
      {
        "heading": "Insurance & GST Invoicing",
        "body": "Backed by $10 Million Public Liability Insurance and National Police-Checked crews. All commercial rates are plus 10% GST."
      }
    ]
  }
} as Record<ServiceTermsKey, ServiceTermsBundle>;

/**
 * Resolves the exact Squeaky Kleaners Terms & Conditions bundle matching a lead/job's service type.
 */
export function resolveServiceTerms(
  serviceType?: string | null
): ServiceTermsBundle {
  const s = String(serviceType || "").trim().toLowerCase();

  if (/airbnb|short[-\s]?stay|holiday\s*let/.test(s)) {
    return SERVICE_TERMS_BY_KEY.airbnb;
  }
  if (/end\s*of\s*lease|bond\s*clean|vacate\s*clean|move[-\s]?out/.test(s)) {
    return SERVICE_TERMS_BY_KEY.eol;
  }
  if (/house\s*clean|residential|home\s*clean|spring\s*clean|deep\s*clean|regular\s*clean/.test(s)) {
    return SERVICE_TERMS_BY_KEY.house;
  }
  if (/carpet|couch|sofa|upholstery|mattress|rug/.test(s)) {
    return SERVICE_TERMS_BY_KEY.carpet;
  }
  if (/oven|bbq|barbecue|cooktop|rangehood/.test(s)) {
    return SERVICE_TERMS_BY_KEY.oven;
  }
  if (/hard\s*floor|tile|grout|strip\s*&?\s*seal|pressure\s*wash|window|stone|terrazzo|paver|driveway/.test(s)) {
    return SERVICE_TERMS_BY_KEY.floor;
  }
  if (/commercial|strata|office|warehouse|shopfit|medical|clinic|retail|showroom|gym|venue|builder/.test(s)) {
    return SERVICE_TERMS_BY_KEY.commercial;
  }
  if (/junk|rubbish|waste|cardboard|clear[-\s]?out|removal|dump|pickup|garden\s*pile/.test(s)) {
    return SERVICE_TERMS_BY_KEY.junk;
  }

  return SERVICE_TERMS_BY_KEY.general;
}
