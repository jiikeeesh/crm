// Shared contract template, field definitions & validation.
// Used by the public signing page, the server action, and the PDF generator.

export const COMPANY = {
  legalName: "Squeaky Kleaners Pty Ltd",
  abn: "69671705552",
  address: "200A Marion St, Bankstown NSW",
  signatoryName: "Ritesh Kumar Dev",
  signatoryTitle: "Director",
} as const;

export const CONTRACT_TITLE = "SOLE TRADER / SUBCONTRACTOR SERVICES AGREEMENT";
export const CONTRACT_SUBTITLE =
  "(Applicable to Sole ABN Holders and Subcontractors)";
export const CONTRACT_INTRO =
  "This Subcontractor Services Agreement (\u201CAgreement\u201D) is made on:";

export type ContractTemplateId = "STANDARD" | "COMPREHENSIVE";

export interface ContractTemplateDefinition {
  id: ContractTemplateId;
  label: string;
  shortLabel: string;
  description: string;
  title: string;
  subtitle: string;
  intro: string;
  sectionCount: number;
  sections: ContractSection[];
  acceptanceCheckboxes: {
    understanding: string;
    independent: string;
    terms: string;
  };
}

export interface ContractClause {
  n?: string;
  text: string;
  bullets?: string[];
  after?: string;
}

export interface ContractSection {
  heading: string;
  clauses: ContractClause[];
}

export const CONTRACT_SECTIONS: ContractSection[] = [
  {
    heading:
      "1. ROLE OF THE COMPANY (JOB REFERRAL & COORDINATION ENTITY) TO CONTRACTORS",
    clauses: [
      {
        n: "1.1",
        text: "The Company operates strictly as a job referral and coordination entity. The Company receives cleaning and/or related service requests from third-party clients or organisations and refers such jobs to the Contractors for completion.",
      },
      {
        n: "1.2",
        text: "The Company\u2019s role is limited to the following:",
        bullets: [
          "Receiving cleaning or related service requests from clients or third parties",
          "Referring, allocating, or offering such jobs to the Contractor",
          "Coordinating basic job-related details, including location, timing, and general scope of work",
          "Charging, receiving, or retaining an agreed service margin, commission, or referral fee",
        ],
      },
      {
        n: "1.3",
        text: "All services referred by the Company are carried out solely by the Subcontractor or Sole Trader (ABN Holder), who accepts full and sole responsibility for the execution, quality, safety, and compliance of all work performed, including adherence to all applicable laws, regulations, and industry standards.",
      },
    ],
  },
  {
    heading: "2. APPOINTMENT",
    clauses: [
      {
        n: "2.1",
        text: "The Company may offer jobs to the Contractor from time to time.",
      },
      {
        n: "2.2",
        text: "Services may include (but are not limited to):",
        bullets: [
          "End of Lease / Bond Cleaning",
          "Carpet & Steam Cleaning",
          "Tile & Grout Cleaning",
          "Pressure Cleaning",
          "Upholstery / Mattress Cleaning",
          "Re-cleans / Complaint Rectification",
        ],
      },
      {
        n: "2.3",
        text: "The Company does not guarantee any minimum work volume.",
      },
    ],
  },
  {
    heading: "3. INDEPENDENT CONTRACTOR STATUS",
    clauses: [
      {
        n: "3.1",
        text: "The Contractor is engaged strictly as an independent contractor.",
      },
      {
        n: "3.2",
        text: "Nothing in this Agreement creates:",
        bullets: ["Employment relationship", "Partnership", "Joint venture", "Agency"],
      },
      {
        n: "3.3",
        text: "The Contractor is fully responsible for:",
        bullets: [
          "GST, tax, PAYG, superannuation",
          "Workers\u2019 compensation (if applicable)",
          "Their own staff (if any)",
          "Compliance with all laws",
        ],
      },
    ],
  },
  {
    heading: "4. JOB ACCEPTANCE & PERFORMANCE",
    clauses: [
      {
        n: "4.1",
        text: "Jobs may be offered via phone, SMS, WhatsApp, or booking system.",
      },
      {
        n: "4.2",
        text: "The Contractor may accept or decline jobs at their discretion.",
      },
      {
        n: "4.3",
        text: "Once accepted, the Contractor is fully responsible for:",
        bullets: [
          "Completing the job to professional standards",
          "Following the agreed scope",
          "Compliance with all legal and safety requirements",
        ],
      },
      {
        n: "4.4",
        text: "Failure to attend, delays, poor workmanship, or cancellation may result in:",
        bullets: ["Non-payment", "Payment deductions", "Immediate termination"],
      },
    ],
  },
  {
    heading: "5. PAYMENT & DEDUCTIONS",
    clauses: [
      {
        n: "5.1",
        text: "Payment structure:",
        bullets: ["Percentage per job OR", "Fixed agreed rate"],
      },
      {
        n: "5.2",
        text: "Payments are made fortnightly upon valid invoice submission.",
      },
      {
        n: "5.3",
        text: "The Company has full authority to deduct amounts for:",
        bullets: [
          "Client refunds due to Contractor fault",
          "Re-cleans due to poor workmanship",
          "Property damage",
          "Equipment damage or misuse",
          "Any financial loss caused by the Contractor",
        ],
      },
      {
        n: "5.4",
        text: "The Contractor irrevocably authorises the Company to make such deductions.",
      },
    ],
  },
  {
    heading: "6. EQUIPMENT & COMPANY PROPERTY",
    clauses: [
      {
        n: "6.1",
        text: "The Contractor is responsible for all equipment used, including Company-provided equipment.",
      },
      {
        n: "6.2",
        text: "Any damage, loss, theft, or misuse of Company equipment must be paid for by the Contractor.",
      },
      {
        n: "6.3",
        text: "The Company may:",
        bullets: [
          "Recover repair/replacement costs",
          "Deduct costs from payments",
        ],
      },
    ],
  },
  {
    heading: "7. VEHICLES & DRIVING LIABILITY",
    clauses: [
      {
        n: "7.1",
        text: "If the Contractor drives:",
        bullets: [
          "A Company vehicle",
          "A Company van",
          "Any vehicle for Company work",
        ],
        after: "they do so entirely at their own risk.",
      },
      {
        n: "7.2",
        text: "The Company is NOT liable for:",
        bullets: ["Fines", "Penalties", "Accidents", "Vehicle damage", "Injuries"],
      },
      {
        n: "7.3",
        text: "The Contractor is 100% responsible, regardless of vehicle ownership.",
      },
    ],
  },
  {
    heading: "8. DAMAGE, LOSS & LIABILITY",
    clauses: [
      { n: "8.1", text: "Any damage or incident will be assessed fairly." },
      {
        n: "8.2",
        text: "If caused by the Contractor, the Company may:",
        bullets: ["Recover full costs", "Deduct payments", "Claim insurance excess"],
      },
      {
        n: "8.3",
        text: "The Contractor accepts full financial liability for:",
        bullets: ["Property damage", "Losses", "Negligence"],
      },
    ],
  },
  {
    heading: "9. WORK HEALTH & SAFETY (NSW)",
    clauses: [
      {
        n: "9.1",
        text: "The Contractor is the primary duty holder under NSW WHS laws.",
      },
      {
        n: "9.2",
        text: "The Company holds no responsibility for injuries unless legally required.",
      },
    ],
  },
  {
    heading: "10. INSURANCE & INDEMNITY",
    clauses: [
      {
        n: "10.1",
        text: "The Contractor must maintain:",
        bullets: [
          "Public Liability Insurance (minimum $10M)",
          "Workers Compensation (if required)",
        ],
      },
      {
        n: "10.2",
        text: "The Contractor indemnifies the Company against ALL claims including:",
        bullets: [
          "Injury or death",
          "Property damage",
          "Legal disputes",
          "Contractor negligence",
        ],
      },
    ],
  },
  {
    heading: "11. NON-SOLICITATION & CONFIDENTIALITY",
    clauses: [
      {
        n: "11.1",
        text: "The Contractor must not contact or take clients directly during or within 12 months after termination.",
      },
      {
        n: "11.2",
        text: "All Company data, pricing, and clients are confidential.",
      },
    ],
  },
  {
    heading: "12. TERMINATION",
    clauses: [
      { n: "12.1", text: "Either party may terminate with 14 days\u2019 notice." },
      {
        n: "12.2",
        text: "Immediate termination applies for:",
        bullets: ["Misconduct", "Poor performance", "Breach of agreement"],
      },
    ],
  },
  {
    heading: "13. LEGAL PROTECTION & COMPANY RIGHTS",
    clauses: [
      {
        n: "13.1",
        text: "The Company, its director, and staff are not liable for:",
        bullets: [
          "False claims",
          "Misleading complaints",
          "Exaggerated disputes arising from Contractor work.",
        ],
      },
      {
        n: "13.2",
        text: "The Contractor bears full responsibility for resolving such matters.",
      },
      {
        n: "13.3",
        text: "The Company reserves full rights to:",
        bullets: [
          "Take legal action",
          "Recover damages",
          "Claim compensation",
          "Enforce indemnity",
        ],
      },
      {
        n: "13.4",
        text: "The Contractor agrees to fully cooperate and reimburse all costs.",
      },
    ],
  },
  {
    heading: "14. NO LIABILITY FOR BUSINESS LOSSES",
    clauses: [
      {
        text: "The Company shall not be liable for:",
        bullets: ["Loss of income", "Loss of work", "Missed opportunities"],
      },
    ],
  },
  {
    heading: "15. GOVERNING LAW",
    clauses: [
      {
        text: "This Agreement is governed by the laws of New South Wales, Australia.",
      },
    ],
  },
  {
    heading: "16. ACCEPTANCE",
    clauses: [
      {
        text: "By signing, the Contractor confirms:",
        bullets: [
          "Full understanding",
          "Independent status",
          "Acceptance of all terms",
        ],
      },
    ],
  },
];

export const COMPREHENSIVE_CONTRACT_SECTIONS: ContractSection[] = [
  {
    heading: "1. ROLE OF THE COMPANY & DEFINITIONS",
    clauses: [
      {
        n: "1.1",
        text: "Coordination Entity: Squeaky Kleaners Pty Ltd (the \u201CCompany\u201D) operates strictly as a job referral, client management, and coordination entity. The Company receives cleaning, floor care, rubbish removal, and related service requests from residential, commercial, strata, and real estate clients and refers or allocates such jobs to independent subcontractors (the \u201CContractor\u201D) for completion.",
      },
      {
        n: "1.2",
        text: "Scope of Company Role: The Company\u2019s role is strictly limited to:",
        bullets: [
          "Receiving service requests, quotes, and bookings from clients or third parties;",
          "Referring, allocating, or offering jobs to the Contractor at the Company\u2019s sole discretion;",
          "Coordinating basic job-related details (location, timing, checklist, and general scope of work); and",
          "Invoicing clients and charging, receiving, or retaining an agreed service margin, commission, or coordination fee.",
        ],
      },
      {
        n: "1.3",
        text: "Sole Execution Responsibility: All services referred by the Company are performed solely by the Contractor as an independent business (ABN Holder). The Contractor accepts full and sole responsibility for the execution, quality, safety, environmental compliance, and legality of all work performed, including strict adherence to all applicable New South Wales (NSW) and Commonwealth laws, regulations, and industry standards.",
      },
    ],
  },
  {
    heading: "2. ENGAGEMENT & SCOPE OF SERVICES",
    clauses: [
      {
        n: "2.1",
        text: "Non-Exclusive Engagement: The Company may offer jobs to the Contractor from time to time on a non-exclusive, ad-hoc basis.",
      },
      {
        n: "2.2",
        text: "Services: Referred services may include, but are not limited to:",
        bullets: [
          "End of Lease / Bond Cleaning (subject to the 60+ point handover standard and 72-Hour Free Re-Clean Guarantee);",
          "House & Airbnb Cleaning;",
          "Carpet, Couch, Upholstery, Mattress & Rug Steam Cleaning (110\u00B0C steam extraction);",
          "Hard Floor Stripping & Sealing, Tile & Grout Scrubbing, High-Pressure Washing & Window Cleaning;",
          "Commercial, Office, Commercial Kitchen, Strata & Builders Handover Cleaning;",
          "Oven & BBQ Heavy-Duty Degreasing;",
          "EPA-Sorted Junk, Rubbish, Furniture & Green Waste Removal; and",
          "Re-cleans, defect rectifications, and complaint resolutions.",
        ],
      },
      {
        n: "2.3",
        text: "No Minimum Volume Guarantee: The Company makes no representation, warranty, or guarantee regarding any minimum number of jobs, hours, or income. The Company reserves the unrestricted right to engage other contractors or perform services directly at any time.",
      },
    ],
  },
  {
    heading: "3. INDEPENDENT CONTRACTOR STATUS",
    clauses: [
      {
        n: "3.1",
        text: "Legal Relationship: The Contractor is engaged strictly as an independent contractor carrying on a business in their own right. The Contractor must maintain an active Australian Business Number (ABN) and notify the Company immediately if their ABN is cancelled or suspended.",
      },
      {
        n: "3.2",
        text: "No Employment Relationship: Nothing in this Agreement creates, or is intended to create, an employment relationship, partnership, joint venture, franchise, or agency between the Company and the Contractor. The Contractor has no authority to bind the Company, incur debt, or make representations on the Company\u2019s behalf.",
      },
      {
        n: "3.3",
        text: "Statutory & Tax Obligations: The Contractor is solely responsible for:",
        bullets: [
          "All GST, income tax, PAYG instalments, and business registrations;",
          "Superannuation obligations (for themselves and any workers they engage);",
          "Workers\u2019 compensation insurance (where required by NSW law);",
          "Any employees, assistants, or sub-subcontractors engaged by the Contractor (who must first be approved in writing by the Company and hold valid Police Checks); and",
          "Compliance with all Fair Work, tax, privacy, and environmental laws (including lawful EPA-compliant waste disposal).",
        ],
      },
    ],
  },
  {
    heading: "4. JOB ACCEPTANCE, PERFORMANCE & 72-HOUR GUARANTEE",
    clauses: [
      {
        n: "4.1",
        text: "Dispatch & Discretion: Jobs may be offered via phone, SMS, WhatsApp, email, or the Company\u2019s booking system. The Contractor retains the right to accept or decline any job offer prior to acceptance.",
      },
      {
        n: "4.2",
        text: "Binding Commitment Upon Acceptance: Once a job is accepted, the Contractor is legally bound to:",
        bullets: [
          "Arrive punctually within the scheduled dispatch window;",
          "Follow the Company\u2019s standardised checklists and client scope strictly;",
          "Capture and submit clear, timestamped before-and-after handover photos to the Company upon job completion; and",
          "Maintain professional conduct, appearance, and communication at all times.",
        ],
      },
      {
        n: "4.3",
        text: "Mandatory Re-Clean & Defect Rectification (72-Hour Guarantee): Where a job is covered by the Company\u2019s 100% Bond-Back Inspection Guarantee (72-Hour Free Re-Clean) or any client satisfaction guarantee, and a real estate agent, property manager, or client flags any checklist item or defect, the Contractor must return to rectify the issue at zero additional cost to the Company or client within 24\u201348 hours of notification (or as required by the inspection deadline).",
      },
      {
        n: "4.4",
        text: "Failure to Perform: Failure to attend, unexcused delays, incomplete checklists, failure to provide completion photos, poor workmanship, refusal to perform a required re-clean, or last-minute cancellation entitles the Company, at its absolute discretion, to:",
        bullets: [
          "Engage an alternative contractor or rectify the job and deduct 100% of the replacement cost from the Contractor;",
          "Withhold payment in whole or in part;",
          "Issue payment deductions for losses incurred; and/or",
          "Immediately terminate this Agreement.",
        ],
      },
    ],
  },
  {
    heading: "5. INVOICING, PAYMENT, SET-OFF & DEDUCTIONS",
    clauses: [
      {
        n: "5.1",
        text: "Payment Structure: Fees will be agreed prior to job acceptance as either a fixed rate per job or an agreed percentage of the net job fee (excluding GST unless the Contractor is GST-registered and issues a valid Tax Invoice).",
      },
      {
        n: "5.2",
        text: "Payment Cycle: Undisputed payments are processed fortnightly (or as otherwise agreed in writing) strictly upon receipt of a valid, compliant Tax Invoice containing the Contractor\u2019s ABN, job reference numbers, and verified handover photos.",
      },
      {
        n: "5.3",
        text: "Broad Right of Set-Off & Deduction: The Company has full, unconditional authority to withhold, set off, or deduct from any monies owed (or to become owed) to the Contractor any amounts relating to:",
        bullets: [
          "Client refunds, chargebacks, or discounts issued due to the Contractor\u2019s fault, delay, or poor workmanship;",
          "Re-clean costs paid to third-party contractors if the Contractor fails or refuses to rectify a job;",
          "Property damage, lost keys/fobs, call-out fees, or locksmith costs;",
          "Damage, loss, theft, or misuse of Company equipment, consumables, or vehicles;",
          "Unauthorised tip/disposal fees, fines, or environmental penalties; and",
          "Any direct or indirect financial loss, administrative fee, or legal cost incurred by the Company due to the Contractor\u2019s breach or negligence.",
        ],
      },
      {
        n: "5.4",
        text: "Irrevocable Authorisation: The Contractor irrevocably authorises the Company to make the deductions listed in Clause 5.3. Where deductions exceed the monies owed to the Contractor, the balance becomes a debt immediately due and payable to the Company within 7 days of written demand.",
      },
    ],
  },
  {
    heading: "6. EQUIPMENT, CHEMICALS & COMPANY PROPERTY",
    clauses: [
      {
        n: "6.1",
        text: "Contractor Gear & Standards: Unless agreed otherwise in writing, the Contractor is responsible for supplying and maintaining their own commercial-grade equipment, tools, PPE, and eco-safe/non-toxic cleaning solutions in safe working order.",
      },
      {
        n: "6.2",
        text: "Company-Provided Property: If the Company provides any equipment (e.g., steam extractors, rotary scrubbers, vacuums), keys, swipe cards, uniforms, or consumables, legal title remains strictly with the Company. The Contractor must care for such property and return it immediately upon request or upon termination of this Agreement.",
      },
      {
        n: "6.3",
        text: "Liability for Loss or Damage: Any damage (fair wear and tear excepted), loss, theft, or misuse of Company property must be reimbursed in full by the Contractor at current replacement value, and the Company may deduct such costs directly from Contractor invoices.",
      },
    ],
  },
  {
    heading: "7. VEHICLES & DRIVING LIABILITY",
    clauses: [
      {
        n: "7.1",
        text: "Assumption of Risk: If the Contractor drives a Company vehicle, Company van, or their own vehicle while performing Company-referred work, they do so entirely at their own risk. The Contractor warrants that they hold a current, valid Australian driver\u2019s licence appropriate for the vehicle class.",
      },
      {
        n: "7.2",
        text: "Exclusion of Company Liability: To the fullest extent permitted by law, the Company is not liable for any traffic infringements, parking fines, toll charges, speeding penalties, accidents, towing fees, vehicle damage, or personal injuries arising from the Contractor\u2019s operation of any vehicle.",
      },
      {
        n: "7.3",
        text: "Full Contractor Responsibility: The Contractor bears 100% financial responsibility for any fines, penalties, insurance excesses, or third-party claims arising from their driving, regardless of vehicle ownership, and authorises the Company to nominate the Contractor as the responsible driver with NSW authorities and deduct associated administrative/toll fees.",
      },
    ],
  },
  {
    heading: "8. DAMAGE, LOSS, KEYS & LIABILITY",
    clauses: [
      {
        n: "8.1",
        text: "Immediate Reporting: The Contractor must notify the Company immediately (and no later than 2 hours after occurrence) of any property damage, breakage, lost keys/security passes, safety incident, or client dispute occurring on site, accompanied by photographic evidence.",
      },
      {
        n: "8.2",
        text: "Assessment & Recovery: Any damage or incident will be assessed in good faith based on client reports, real estate inspection notes, and photos. If the Company determines the loss was caused by the Contractor (or their personnel), the Company may:",
        bullets: [
          "Recover 100% of repair or replacement costs;",
          "Deduct the cost directly from pending or future payments; and/or",
          "Require the Contractor to pay any applicable insurance excess.",
        ],
      },
      {
        n: "8.3",
        text: "Strict Financial Liability: The Contractor accepts full financial liability for all property damage, consequential losses (including lost rental income or delayed settlements), negligence, or theft committed by the Contractor or anyone accompanying them on site.",
      },
    ],
  },
  {
    heading: "9. WORK HEALTH & SAFETY (NSW) & ENVIRONMENTAL COMPLIANCE",
    clauses: [
      {
        n: "9.1",
        text: "Primary Duty Holder: Under the Work Health and Safety Act 2011 (NSW), the Contractor is an independent Person Conducting a Business or Undertaking (PCBU) and acts as the primary duty holder for the health and safety of themselves, their workers, and any persons affected by their work.",
      },
      {
        n: "9.2",
        text: "SWMS & SafeWork NSW Compliance: For all commercial, strata, builders, height-access, or hazardous jobs, the Contractor must prepare, read, sign, and strictly comply with all Safe Work Method Statements (SWMS), Safety Data Sheets (SDS), and SafeWork NSW guidelines.",
      },
      {
        n: "9.3",
        text: "EPA & Waste Compliance: When performing rubbish, furniture, or green waste removal, the Contractor must transport and dispose of all waste legally at licensed EPA-approved facilities. Illegal dumping is strictly prohibited; the Contractor is 100% liable for any EPA fines, clean-up notices, or legal penalties.",
      },
      {
        n: "9.4",
        text: "Exclusion of Liability: The Company holds no responsibility for injuries, illnesses, or safety breaches suffered or caused by the Contractor, except to the extent that liability cannot be excluded under NSW law.",
      },
    ],
  },
  {
    heading: "10. INSURANCE, POLICE CHECKS & INDEMNITY",
    clauses: [
      {
        n: "10.1",
        text: "Mandatory Insurance & Clearances: Prior to commencing any work and throughout the term of this Agreement, the Contractor must maintain at their own expense:",
        bullets: [
          "Public Liability Insurance with a minimum cover of $10,000,000 ($10M) per occurrence (noting the Company as an interested party where requested);",
          "Workers\u2019 Compensation Insurance (as required under NSW legislation for any employees/helpers); and",
          "National Police Clearance Certificate (current and valid).",
        ],
        after:
          "Certificates of Currency and clearance records must be provided to the Company upon request. Failure to maintain valid coverage entitles the Company to suspend jobs or terminate this Agreement immediately.",
      },
      {
        n: "10.2",
        text: "Broad Indemnity: The Contractor unconditionally indemnifies, defends, and holds harmless the Company, its directors, officers, employees, and agents from and against all claims, demands, suits, actions, fines, penalties, damages, losses, and legal costs (on a full indemnity basis) arising out of or connected with:",
        bullets: [
          "Personal injury, illness, or death of any person;",
          "Loss of or damage to any real or personal property;",
          "Any breach of this Agreement, negligence, or wilful misconduct by the Contractor;",
          "Any employment, tax, superannuation, or workers\u2019 compensation claim brought by the Contractor or their staff; and",
          "Any regulatory, WHS, privacy, or EPA enforcement action resulting from the Contractor\u2019s acts or omissions.",
        ],
      },
    ],
  },
  {
    heading: "11. CONFIDENTIALITY, INTERNAL INFORMATION PROTECTION & DATA SECURITY",
    clauses: [
      {
        n: "11.1",
        text: "Confidential & Internal Information: \u201CConfidential Information\u201D includes all non-public information belonging to or controlled by the Company, including but not limited to:",
        bullets: [
          "Client lists, contact details, addresses, property access codes, lockbox PINs, and alarm codes;",
          "Company pricing structures, margins, commission rates, quotes, invoices, and financial records;",
          "Dispatch systems, WhatsApp/SMS booking chats, scheduling tools, software logins, and passwords;",
          "Standardised checklists, SWMS templates, training materials, operational manuals, and marketing strategies; and",
          "Details of other subcontractors, staff, or business partners.",
        ],
      },
      {
        n: "11.2",
        text: "Strict Non-Disclosure & Permitted Use: The Contractor must keep all Confidential Information strictly secret and confidential during the term of this Agreement and indefinitely after termination. Confidential Information may be used solely to perform an assigned job for the Company. The Contractor must not:",
        bullets: [
          "Copy, screenshot, photograph, download, forward, sell, or store Company data or client details on personal/third-party databases;",
          "Disclose or leak any internal Company pricing, disputes, procedures, or client information to any competitor, client, real estate agent, third party, or on social media / online platforms / public forums; or",
          "Share dispatch logins, job details, or access codes with any unauthorised person.",
        ],
      },
      {
        n: "11.3",
        text: "Mandatory Return & Deletion: Upon request or immediately upon termination of this Agreement, the Contractor must permanently delete all Confidential Information from all personal devices and return all physical records to the Company.",
      },
      {
        n: "11.4",
        text: "Legal Action for Information Leaks: The Contractor expressly acknowledges that any unauthorised disclosure, leak, misuse, or theft of Confidential Information or internal Company data constitutes a serious material breach of this Agreement and may cause irreparable commercial and reputational damage to the Company. In the event of any leak or suspected breach, the Company reserves the unrestricted right to:",
        bullets: [
          "Immediately terminate this Agreement without notice and withhold all pending payments pending investigation;",
          "Pursue immediate civil legal action, including urgent court injunctions (restraining orders) to stop further disclosure;",
          "Claim full liquidated and/or unliquidated damages, compensation for lost business, reputational harm, and an account of profits;",
          "Report unlawful access, theft, or privacy breaches to the NSW Police Force, the Office of the Australian Information Commissioner (OAIC), or relevant regulatory authorities where applicable; and",
          "Recover 100% of the Company\u2019s legal costs (on an indemnity basis) and forensic investigation expenses from the Contractor.",
        ],
      },
    ],
  },
  {
    heading: "12. NON-SOLICITATION & NON-CIRCUMVENTION",
    clauses: [
      {
        n: "12.1",
        text: "Restraint Period: During the term of this Agreement and for a period of 12 months (or, if a court finds 12 months unenforceable, 6 months; or if unenforceable, 3 months) following termination or the date of the last completed job, the Contractor must not, directly or indirectly:",
        bullets: [
          "Solicit, canvass, approach, quote, or accept direct cleaning or related work from any client, property manager, real estate agency, or strata committee introduced by the Company;",
          "Induce or encourage any Company client to cancel, reduce, or move their business away from the Company; or",
          "Poach or entice any Company staff member or fellow subcontractor to leave the Company.",
        ],
      },
      {
        n: "12.2",
        text: "Liquidated Recovery: If the Contractor breaches Clause 12.1, the Contractor agrees to pay the Company a fee equal to 30% of the gross revenue generated from the solicited client during the restraint period, or the Company\u2019s actual lost profit (whichever is greater), as a genuine pre-estimate of the Company\u2019s loss and goodwill.",
      },
    ],
  },
  {
    heading: "13. INTELLECTUAL PROPERTY & SOCIAL MEDIA",
    clauses: [
      {
        n: "13.1",
        text: "Ownership of Photos & Content: All before-and-after photos, videos, checklists, and completion reports taken by the Contractor on Company-referred jobs become the sole intellectual property of the Company upon creation and may be used by the Company for quality assurance, dispute resolution, and marketing.",
      },
      {
        n: "13.2",
        text: "Brand & Social Media Restrictions: The Contractor must not post photos of Company clients\u2019 properties, Company branding, or any disparaging, defamatory, or negative remarks about the Company, its directors, or its clients on any social media platform, review site, or public forum.",
      },
    ],
  },
  {
    heading: "14. TERMINATION",
    clauses: [
      {
        n: "14.1",
        text: "Termination on Notice: Either party may terminate this Agreement for convenience by providing 14 days\u2019 written notice to the other party.",
      },
      {
        n: "14.2",
        text: "Immediate Termination by Company: The Company may terminate this Agreement immediately without notice (and without liability to the Contractor) if the Contractor:",
        bullets: [
          "Commits any breach of Confidentiality (Clause 11) or Non-Solicitation (Clause 12);",
          "Engages in misconduct, dishonesty, theft, harassment, or verbal abuse toward clients or Company staff;",
          "Performs substandard work, refuses a required re-clean, or abandons an accepted job;",
          "Fails to maintain required insurance, ABN, or police clearances;",
          "Breaches NSW WHS laws or engages in illegal waste dumping; or",
          "Acts in any way that damages or risks damaging the Company\u2019s reputation or client relationships.",
        ],
      },
      {
        n: "14.3",
        text: "Survival: Clauses 5.3\u20135.4, 7, 8, 10.2, 11, 12, 13, 15, and 16 survive the termination of this Agreement indefinitely.",
      },
    ],
  },
  {
    heading: "15. LEGAL PROTECTION, DISPUTES & COMPANY RIGHTS",
    clauses: [
      {
        n: "15.1",
        text: "No Liability for Third-Party Claims: The Company, its directors, officers, and staff are not liable for any false claims, misleading complaints, bad-faith reviews, or exaggerated disputes arising out of or connected to the Contractor\u2019s work.",
      },
      {
        n: "15.2",
        text: "Contractor Cooperation: The Contractor bears full responsibility for assisting the Company in resolving any client, regulatory, or Fair Trading disputes relating to their jobs, including providing written statements, evidence, and records within 48 hours of request.",
      },
      {
        n: "15.3",
        text: "Full Enforcement Rights: The Company reserves all rights at law and in equity to take legal action, recover damages, enforce indemnities, seek injunctions, and claim full indemnity legal costs for any breach of this Agreement.",
      },
    ],
  },
  {
    heading: "16. LIMITATION OF LIABILITY & NO BUSINESS LOSSES",
    clauses: [
      {
        text: "To the maximum extent permitted by law, the Company shall not be liable for any loss of income, loss of profits, loss of anticipated work, loss of opportunity, vehicle/equipment downtime, or any indirect, special, or consequential loss arising from this Agreement or the cancellation/non-allocation of jobs.",
      },
    ],
  },
  {
    heading: "17. GOVERNING LAW & SEVERABILITY",
    clauses: [
      {
        n: "17.1",
        text: "Governing Law: This Agreement is governed by and construed in accordance with the laws of New South Wales, Australia, and both parties submit to the exclusive jurisdiction of the courts of New South Wales.",
      },
      {
        n: "17.2",
        text: "Severability: If any provision or part of a provision of this Agreement is held to be invalid, illegal, or unenforceable by a court, that part shall be read down or severed to the minimum extent necessary so that the remaining provisions continue in full force and effect.",
      },
      {
        n: "17.3",
        text: "Entire Agreement: This Agreement constitutes the entire understanding between the parties and supersedes all prior verbal or written discussions.",
      },
    ],
  },
  {
    heading: "18. ACCEPTANCE & EXECUTION",
    clauses: [
      {
        text: "By signing below, the Contractor acknowledges and confirms that:",
        bullets: [
          "They have read, understood, and had the opportunity to seek independent legal advice regarding all 18 sections of this Agreement;",
          "They operate strictly as an independent contractor (not an employee) and hold a valid ABN, required insurances, and clearances; and",
          "They unconditionally accept and agree to be bound by all terms, including the Confidentiality, Legal Action for Leaks, Deduction, Indemnity, and Non-Solicitation provisions.",
        ],
      },
    ],
  },
];

export const CONTRACT_TEMPLATES: Record<
  ContractTemplateId,
  ContractTemplateDefinition
> = {
  STANDARD: {
    id: "STANDARD",
    label: "Standard Agreement (16 Sections)",
    shortLabel: "Standard (16s)",
    description:
      "Original Sole Trader / Subcontractor Services Agreement (16 sections).",
    title: CONTRACT_TITLE,
    subtitle: CONTRACT_SUBTITLE,
    intro: CONTRACT_INTRO,
    sectionCount: 16,
    sections: CONTRACT_SECTIONS,
    acceptanceCheckboxes: {
      understanding:
        "I have read and understood all 16 sections of this Sole Trader / Subcontractor Services Agreement.",
      independent:
        "I am an independent ABN contractor responsible for my own tax, GST, super, insurance, and WHS compliance.",
      terms:
        "I accept all terms and agree my digital signature is legally binding under NSW law.",
    },
  },
  COMPREHENSIVE: {
    id: "COMPREHENSIVE",
    label: "Comprehensive NSW Agreement (18 Sections)",
    shortLabel: "Comprehensive (18s)",
    description:
      "Full 18-section NSW Independent Subcontractor Agreement (72-Hour Guarantee, WHS/EPA, Data Security & Non-Solicitation).",
    title: "INDEPENDENT SUBCONTRACTOR SERVICES AGREEMENT (NSW)",
    subtitle:
      "(Comprehensive 18-Section Agreement — Applicable to ABN Subcontractors)",
    intro: CONTRACT_INTRO,
    sectionCount: 18,
    sections: COMPREHENSIVE_CONTRACT_SECTIONS,
    acceptanceCheckboxes: {
      understanding:
        "I have read, understood, and had the opportunity to seek independent legal advice regarding all 18 sections of this Agreement.",
      independent:
        "I operate strictly as an independent contractor (not an employee) and hold a valid ABN, required insurances ($10M Public Liability), and clearances.",
      terms:
        "I unconditionally accept and agree to be bound by all terms, including the Confidentiality, Legal Action for Leaks, Deduction, Indemnity, and Non-Solicitation provisions.",
    },
  },
};

export function normalizeContractTemplateId(
  value: unknown
): ContractTemplateId {
  return String(value || "").trim().toUpperCase() === "COMPREHENSIVE"
    ? "COMPREHENSIVE"
    : "STANDARD";
}

export function getContractTemplate(
  value?: string | null
): ContractTemplateDefinition {
  return CONTRACT_TEMPLATES[normalizeContractTemplateId(value)];
}

// ---------------------------------------------------------------------------
// Contractor form fields
// ---------------------------------------------------------------------------

export interface ContractFormValues {
  fullLegalName: string;
  abn: string;
  address: string;
  phone: string;
  email: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  bankAccountName: string;
  bankBsb: string;
  bankAccountNumber: string;
  gstRegistered: boolean;
  insuranceProvider: string;
  insurancePolicyNumber: string;
  startDate: string;
}

export type ContractFieldErrors = Partial<Record<keyof ContractFormValues, string>>;

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function normalizeContractForm(
  raw: Record<string, unknown>
): ContractFormValues {
  return {
    fullLegalName: str(raw.fullLegalName).slice(0, 120),
    abn: str(raw.abn).replace(/\s+/g, ""),
    address: str(raw.address).slice(0, 250),
    phone: str(raw.phone).slice(0, 40),
    email: str(raw.email).toLowerCase().slice(0, 160),
    emergencyName: str(raw.emergencyName).slice(0, 120),
    emergencyRelationship: str(raw.emergencyRelationship).slice(0, 60),
    emergencyPhone: str(raw.emergencyPhone).slice(0, 40),
    bankAccountName: str(raw.bankAccountName).slice(0, 120),
    bankBsb: str(raw.bankBsb).replace(/[\s-]/g, ""),
    bankAccountNumber: str(raw.bankAccountNumber).replace(/\s+/g, ""),
    gstRegistered:
      raw.gstRegistered === true ||
      raw.gstRegistered === "on" ||
      raw.gstRegistered === "true",
    insuranceProvider: str(raw.insuranceProvider).slice(0, 120),
    insurancePolicyNumber: str(raw.insurancePolicyNumber).slice(0, 60),
    startDate: str(raw.startDate).slice(0, 10),
  };
}

// Official ATO ABN checksum (modulus 89)
export function isValidAbn(abn: string): boolean {
  if (!/^\d{11}$/.test(abn)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const digits = abn.split("").map(Number);
  digits[0] -= 1;
  const sum = digits.reduce((acc, d, i) => acc + d * weights[i], 0);
  return sum % 89 === 0;
}

export function validateContractForm(v: ContractFormValues): ContractFieldErrors {
  const e: ContractFieldErrors = {};

  if (v.fullLegalName.length < 3) e.fullLegalName = "Full legal name is required.";
  if (!isValidAbn(v.abn)) e.abn = "Enter a valid 11-digit ABN.";
  if (v.address.length < 8) e.address = "Full street address is required.";
  if (v.phone.replace(/\D/g, "").length < 8) e.phone = "Enter a valid phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = "Enter a valid email address.";

  if (v.emergencyPhone && v.emergencyPhone.replace(/\D/g, "").length < 8)
    e.emergencyPhone = "Enter a valid emergency phone number.";

  if (v.bankBsb && !/^\d{6}$/.test(v.bankBsb)) e.bankBsb = "BSB must be 6 digits.";
  if (v.bankAccountNumber && !/^\d{5,9}$/.test(v.bankAccountNumber))
    e.bankAccountNumber = "Account number must be 5\u20139 digits.";

  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.startDate)) e.startDate = "Start date is required.";

  return e;
}

export function validateSignature(
  type: string,
  data: string
): string | null {
  if (type === "DRAWN") {
    if (!data.startsWith("data:image/png;base64,")) return "Please draw your signature.";
    if (data.length < 800) return "Your signature looks empty \u2014 please sign again.";
    if (data.length > 400_000) return "Signature image is too large \u2014 please sign again.";
    return null;
  }
  if (type === "TYPED") {
    if (data.trim().length < 3) return "Please type your full name as your signature.";
    if (data.length > 120) return "Typed signature is too long.";
    return null;
  }
  return "Please provide a signature.";
}

export function formatPayStructure(payType: string, payRate: number): string {
  if (payType === "PERCENTAGE") return `${payRate}% of the job value (percentage per job)`;
  return `A$${payRate.toFixed(2)} (fixed agreed rate per job)`;
}

export function formatAuDate(iso: string | null | undefined): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatAuDateTime(iso: string | null | undefined): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
