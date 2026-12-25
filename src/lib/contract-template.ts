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

export type ContractTemplateId =
  | "STANDARD"
  | "COMPREHENSIVE"
  | "REMOTE_NEPAL"
  | "ROLE_AGREEMENT";

export interface RoleScheduleDetails {
  sourceContractId?: string;
  importedUserId?: string;
  assignedRole: string;
  workMode: string;
  reportingTo: string;
  probationPeriod: string;
  employmentTypeHours: string;
  selectedShift: string;
  agreedCompensation: string;
  dutiesKpis: string;
}

export interface ContractTemplateDefinition {
  id: ContractTemplateId;
  label: string;
  shortLabel: string;
  description: string;
  title: string;
  subtitle: string;
  intro: string;
  keyNotice?: string;
  partyHeading: string;
  idNumberLabel: string;
  requiresAustralianAbn: boolean;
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

export const REMOTE_NEPAL_CONTRACT_SECTIONS: ContractSection[] = [
  {
    heading: "1. ENGAGEMENT MODEL & REMOTE NEPAL STATUS (NO AUSTRALIAN EMPLOYEE RIGHTS)",
    clauses: [
      {
        n: "1.1",
        text: "Remote Nepal Employee Status: The Employee is engaged by the Company solely as a remote Employee operating from outside Australia, specifically from Nepal, to support the Company\u2019s operations remotely.",
      },
      {
        n: "1.2",
        text: "Zero Australian Employment Rights or Entitlements: Because the Employee resides and performs all work remotely from Nepal, the Employee expressly acknowledges and agrees that NO Australian employment rights, laws, or statutory entitlements apply to this engagement. The Employee waives any claim to Australian Fair Work Act entitlements, Australian National Employment Standards (NES), Australian minimum wages, penalty rates, paid annual or sick leave, superannuation, unfair dismissal protections, redundancy pay, or New South Wales workers\u2019 compensation coverage.",
      },
      {
        n: "1.3",
        text: "Sole Responsibility for Local Nepal Compliance: The Employee is 100% solely responsible for registering, reporting, and paying all applicable Nepali income taxes, PAN/VAT obligations, social security contributions, and any other local regulatory filings or fees required in Nepal.",
      },
      {
        n: "1.4",
        text: "No Authority to Bind the Company: The Employee has no authority to sign contracts, incur debts, commit Company funds, issue unapproved refunds or discounts, or make binding legal promises on behalf of the Company without prior written approval from the Director.",
      },
    ],
  },
  {
    heading: "2. HARDWARE, DEVICES, INTERNET & POWER BACKUP (EMPLOYEE RESPONSIBILITY)",
    clauses: [
      {
        n: "2.1",
        text: "Working Laptop / Computer & Tools: The Employee must supply, maintain, repair, and replace at their own sole cost a reliable, fully working laptop or desktop computer, smartphone, headset, peripherals, and licensed software required to perform their duties without interruption.",
      },
      {
        n: "2.2",
        text: "Primary & Mandatory Backup Internet: The Employee must maintain a stable, high-speed primary broadband internet connection suitable for CRM, dispatch, VoIP calling, video meetings, and web tools, PLUS a mandatory backup internet source (such as a mobile 4G/5G hotspot or secondary ISP) to prevent avoidable downtime.",
      },
      {
        n: "2.3",
        text: "Power Backup & Outages: Given potential electricity interruptions or load-shedding in Nepal, the Employee is solely responsible for maintaining a working power backup solution (such as a UPS, inverter, charged power bank, or backup battery) sufficient to cover agreed working hours and protect unsaved work.",
      },
      {
        n: "2.4",
        text: "Utility & Equipment Costs: All home-office expenses\u2014including electricity, internet bills, mobile data, repairs, upgrades, and backup hardware\u2014are borne 100% by the Employee. No reimbursement or allowance applies unless expressly approved by the Company in writing.",
      },
      {
        n: "2.5",
        text: "Device Security & Company Hardware: Every device used to access Company accounts must have password/biometric lock, up-to-date OS security patches, and active antivirus/firewall protection. Any Company-owned hardware or accessories (if ever issued) remain the sole property of the Company and must be returned immediately upon request/exit or paid for at full replacement value if lost, stolen, or damaged.",
      },
      {
        n: "2.6",
        text: "Outage Reporting Rule: If an unforeseen power outage, ISP failure, or hardware breakdown prevents work during agreed hours, the Employee must notify their supervisor or the Director immediately via mobile call/WhatsApp with an estimated recovery time. Repeated, uncommunicated, or avoidable downtime due to lack of basic backup constitutes a breach allowing fee deduction or immediate dismissal.",
      },
    ],
  },
  {
    heading: "3. WORKING HOURS, AVAILABILITY & PERSONAL PERFORMANCE",
    clauses: [
      {
        n: "3.1",
        text: "Operational Hours & Time Zones: The Employee agrees to work in alignment with Greater Sydney operational hours (AEST/AEDT, adjusting automatically for Australian daylight saving changes) and any agreed core overlap windows communicated by the Company.",
      },
      {
        n: "3.2",
        text: "Strict Ban on Outsourcing or Sharing Logins: All assigned work must be performed personally by the signed Employee. Secretly outsourcing, delegating, or subcontracting tasks\u2014or sharing Company logins or passwords with friends, family, or third parties\u2014is strictly prohibited and triggers immediate dismissal and legal action.",
      },
      {
        n: "3.3",
        text: "No Competing Work: During the term of this Agreement, the Employee must not work for, assist, advise, or operate any competing cleaning, end-of-lease, carpet steam, pressure washing, or rubbish removal business targeting Australia or Greater Sydney.",
      },
    ],
  },
  {
    heading: "4. KPIS, PERFORMANCE MONITORING & ANYTIME DISMISSAL",
    clauses: [
      {
        n: "4.1",
        text: "Mandatory KPI Compliance: The Employee must consistently meet and maintain all Company-set Key Performance Indicators (KPIs), response times, quality benchmarks, accuracy standards, and deadlines communicated by the Company from time to time.",
      },
      {
        n: "4.2",
        text: "Company\u2019s Right to Dismiss Anytime for KPI Failure: If the Employee fails to meet, misses, or falls below required KPIs, the Company reserves the unrestricted right to dismiss and terminate the Employee immediately at any time, without prior warning, without notice period, and without severance or additional compensation beyond undisputed amounts for work already verified and accepted by the Company.",
      },
      {
        n: "4.3",
        text: "Unilateral KPI Updates: The Company may revise, update, or tighten KPIs, targets, workflows, and reporting requirements at any time as business needs evolve.",
      },
    ],
  },
  {
    heading: "5. PAYMENT, CURRENCY, FEES & BROAD RIGHT OF SET-OFF",
    clauses: [
      {
        n: "5.1",
        text: "Verified Payment Basis: Compensation is paid strictly according to agreed rates upon verified completion of assigned duties and submission of any required timesheet or payout record. No minimum hours, bonuses, or future income are guaranteed unless explicitly confirmed in writing by the Company.",
      },
      {
        n: "5.2",
        text: "FX, Transfer & Bank Fees: Unless agreed otherwise in writing, all intermediary bank fees, currency conversion spreads, and local receiving-bank charges in Nepal are borne solely by the Employee.",
      },
      {
        n: "5.3",
        text: "Clawbacks, Deductions & Set-Off: The Company reserves the unrestricted right to withhold, deduct, or set off from pending or future payments any amounts arising from unexcused downtime, errors, unauthorised discounts/refunds, chargebacks, damaged Company property, unserved resignation notice (Clause 10.1), or any financial loss caused by the Employee.",
      },
    ],
  },
  {
    heading: "6. INTERNAL SECRECY & ZERO SHARING (EVEN WITH OTHER TEAM MEMBERS)",
    clauses: [
      {
        n: "6.1",
        text: "Strict Need-to-Know / Zero Internal Sharing: The Employee is strictly prohibited from sharing, discussing, forwarding, or disclosing ANY internal Company information\u2014including pay rates, bonuses, commissions, client lists, pricing, margins, logins, passwords, SOPs, internal disputes, or management instructions\u2014with ANY other team member, Employee, contractor, outsider, or competitor.",
      },
      {
        n: "6.2",
        text: "Indefinite Confidentiality: All non-public Company, financial, operational, and client data must remain strictly confidential during the engagement and indefinitely after termination or resignation.",
      },
      {
        n: "6.3",
        text: "No Screenshots, Downloads or Personal Storage: Copying, screenshotting, exporting, downloading, or storing customer details, leads, pricing sheets, or internal chats on personal devices, personal emails, cloud drives, or personal WhatsApp accounts is strictly forbidden.",
      },
      {
        n: "6.4",
        text: "No Public or Social Media Posting: The Employee must not post, comment on, or discuss Company operations, clients, colleagues, internal chats, pay, or disputes on any social media platform, review site, or public forum.",
      },
    ],
  },
  {
    heading: "7. LEGAL ACTION & REMEDIES FOR LEAKS OR BREACHES",
    clauses: [
      {
        n: "7.1",
        text: "Serious Material Breach: Any unauthorised leak, theft, misuse, or sharing of internal Company information or client data\u2014including peer-to-peer sharing with other team members\u2014constitutes a serious material breach of this Agreement.",
      },
      {
        n: "7.2",
        text: "Company Legal Remedies: Upon any actual or suspected breach or leak, the Company reserves full rights to:",
        bullets: [
          "Immediate Suspension & Freeze: Immediately revoke access, dismiss the Employee without notice, and freeze any pending payments during investigation;",
          "Civil Legal Action & Injunctions: Pursue urgent court injunctions, damages, lost profits, and compensation for reputational harm;",
          "Full Cost Recovery: Recover 100% of legal, court, and forensic investigation costs from the Employee; and",
          "Law Enforcement Reporting: Report unlawful access, data theft, fraud, or cyber misconduct to relevant authorities in Australia and/or Nepal.",
        ],
      },
    ],
  },
  {
    heading: "8. DATA SECURITY, ACCESS CONTROLS & INTELLECTUAL PROPERTY (IP)",
    clauses: [
      {
        n: "8.1",
        text: "Company-Owned Systems: All domains, hosting, DNS, CRM systems, ad accounts, emails, cloud drives, and password vaults remain 100% owned and controlled by the Company, with the Director retaining primary owner and billing access.",
      },
      {
        n: "8.2",
        text: "Mandatory MFA & Compromise Reporting: Multi-factor authentication (MFA) must remain enabled on all Company accounts. If any device with access to Company systems is lost, stolen, hacked, or compromised, the Employee must report it immediately so credentials can be rotated.",
      },
      {
        n: "8.3",
        text: "100% Intellectual Property Ownership: All work created, written, designed, coded, or compiled by the Employee in connection with the Company\u2014including SOPs, checklists, scripts, code, website edits, SEO audits, content, spreadsheets, databases, and creatives\u2014becomes the sole and exclusive property of Squeaky Kleaners Pty Ltd immediately upon creation.",
      },
    ],
  },
  {
    heading: "9. NON-SOLICITATION & NON-CIRCUMVENTION",
    clauses: [
      {
        n: "9.1",
        text: "12-Month Client & Lead Restraint: During this Agreement and for 12 months after exit (or, if a court determines 12 months is unenforceable, 6 months; or 3 months), the Employee must not directly or indirectly solicit, contact, divert, or take off-platform any Company client, lead, real estate agent, strata contact, or supplier.",
      },
      {
        n: "9.2",
        text: "Anti-Poaching of Team: During this Agreement and for 12 months after exit, the Employee must not entice, solicit, recruit, or poach any other Employee, remote team member, or field subcontractor of the Company.",
      },
    ],
  },
  {
    heading: "10. TERMINATION, 7-DAY RESIGNATION NOTICE & HANDOVER",
    clauses: [
      {
        n: "10.1",
        text: "7-Day Written Notice Required for Resignation: If the Employee wishes to resign or voluntarily end this Agreement, the Employee MUST provide a minimum of 7 days\u2019 prior written notice to the Company. Failure to serve the full 7-day written notice period entitles the Company to deduct or withhold pending settlement amounts to cover operational disruption and handover losses.",
      },
      {
        n: "10.2",
        text: "Company\u2019s Immediate Dismissal Rights: The Company may dismiss and terminate the Employee immediately at any time, without notice or warning, for failure to meet KPIs (Clause 4.2), sharing internal information with other team members or outsiders (Clause 6), login sharing or unauthorised outsourcing, dishonesty, misconduct, fraud, repeated unexcused outages, or any breach of this Agreement.",
      },
      {
        n: "10.3",
        text: "Mandatory Exit Handover Before Final Pay: Final settlement of any undisputed accrued amount is strictly conditional upon the Employee completing a full handover of active tasks, work-in-progress, SOPs, and credentials, revoking/returning all admin access, and confirming in writing that all Company and client files have been permanently deleted from personal devices.",
      },
    ],
  },
  {
    heading: "11. INDEMNITY, GOVERNING LAW & GENERAL PROTECTIONS",
    clauses: [
      {
        n: "11.1",
        text: "Full Employee Indemnity: The Employee indemnifies and holds harmless the Company, its Director, officers, and representatives from and against all losses, claims, penalties, damages, and legal expenses arising from the Employee\u2019s breach of this Agreement, negligence, data leaks, IP infringement, or unlawful conduct.",
      },
      {
        n: "11.2",
        text: "No Company Liability for Personal/Business Losses: To the maximum extent permitted by law, the Company is not liable for any loss of anticipated income, personal device breakdowns, electricity/internet failures, or indirect/consequential losses.",
      },
      {
        n: "11.3",
        text: "Governing Law & Severability: This Agreement is governed by the laws of New South Wales, Australia, without limiting the Company\u2019s right to pursue injunctions or enforcement proceedings in Nepal where necessary. If any clause or part of a clause is found invalid or unenforceable, it shall be narrowed or severed to the minimum extent needed so all remaining provisions stay in full force and effect.",
      },
      {
        n: "11.4",
        text: "Entire Agreement & Survival: This Agreement represents the entire understanding between the parties and supersedes all prior verbal or written discussions. Clauses 1.2, 5.3, 6, 7, 8, 9, 10.3, and 11 survive termination or resignation indefinitely.",
      },
    ],
  },
];

export const ROLE_AGREEMENT_SECTIONS: ContractSection[] = [
  {
    heading: "2. REPORTING LINE & MANDATORY MASTER PROTOCOL COMPLIANCE",
    clauses: [
      {
        text: "Reporting & Master Protocol terms:",
        bullets: [
          "Standard Reporting Line: The Employee reports directly to, and follows day-to-day operational direction, task prioritisation, QA feedback, and escalation procedures from, the Operations Manager (Nepal).",
          "Operations Manager Exception: Only the Operations Manager reports directly to the Director / Owner of Squeaky Kleaners Pty Ltd (Australia).",
          "Master Protocol Compliance: The Employee must strictly comply with the Company\u2019s Master Remote Employee Agreement (Master Protocol) at all times\u2014including working laptop/device requirements, primary + backup internet, power backup, internal secrecy (zero sharing even with other team members), data security/MFA, KPI standards, and 7-day written resignation notice.",
          "Order of Precedence: If any term in this Role Agreement conflicts with the Master Remote Employee Agreement, the Master Remote Employee Agreement prevails unless explicitly signed off otherwise in writing by the Director.",
        ],
      },
    ],
  },
  {
    heading: "3. THREE (3) MONTH PROBATION PERIOD",
    clauses: [
      {
        text: "Probation terms:",
        bullets: [
          "Duration: The Employee is subject to a mandatory 3-month probation period starting from the Start Date listed in Section 1.",
          "Review & Confirmation: During probation, the Company will assess attendance, shift reliability, responsiveness, communication quality, adherence to the Master Protocol, and KPI performance.",
          "Anytime Dismissal During Probation: In line with the Master Protocol, if the Employee fails to meet required KPIs, standards, or conduct expectations at any time during (or after) the 3-month probation period, the Company may dismiss the Employee immediately without prior warning, notice period, or severance beyond undisputed amounts for verified work already completed.",
        ],
      },
    ],
  },
  {
    heading: "4. WORKING HOURS & SHIFT SELECTION",
    clauses: [
      {
        text: "Shift commitment:",
        bullets: [
          "Shift Commitment: The Employee must complete their agreed daily hours strictly within the assigned Shift / Timing populated in Section 1.",
          "Shift Changes: Any permanent change to shift timing or working hours requires prior written approval from the Operations Manager (or the Director, for the Operations Manager role).",
        ],
      },
    ],
  },
  {
    heading: "6. ACKNOWLEDGEMENT & SIGNATURES",
    clauses: [
      {
        text: "By signing below, the Employee confirms that they have read, understood, and accepted this Role Agreement together with the Master Remote Employee Agreement (Master Protocol), including the 3-month probation period, remote Nepal status (no Australian employee entitlements), anytime KPI dismissal rights, strict zero-sharing secrecy policy, and 7-day written resignation notice.",
      },
    ],
  },
];

const ROLE_GROUP_LABELS: Record<string, string> = {
  SALES_REP: "Sales Representative",
  MANAGER: "Operations Manager (Nepal)",
  DESIGN: "Website & SEO Designer",
  CLEANER: "Subcontractor Cleaner",
  OWNER: "Director / Owner",
};

const ROLE_DEFAULT_KPIS: Record<string, string> = {
  SALES_REP:
    "Respond to incoming leads promptly within agreed SLA; follow up open quotes & AM/PM shift handoffs accurately in Squeaky CRM; send quotes and verify advance deposits; maintain professional phone/Ringotel & email communication.",
  MANAGER:
    "Oversee daily AM/PM shift operations, cleaner dispatch, deposit verification, QA photo checks, team KPI tracking, and escalate operational issues directly to the Director / Owner (Australia).",
  DESIGN:
    "Complete assigned Website & SEO tasks on schedule; maintain WordPress pages, landing pages, Google Search Console indexing/performance, and upload deliverables with clear progress updates in Squeaky CRM.",
  CLEANER:
    "Accept and complete assigned jobs punctually to Squeaky Kleaners checklist standards; upload timestamped Before & After handover photos; verify final payment prior to closing jobs.",
};

export function getDefaultRoleScheduleForGroups(
  groupIds: string[],
  shift?: string | null
): {
  assignedRole: string;
  reportingTo: string;
  selectedShift: string;
  dutiesKpis: string;
} {
  const primary =
    groupIds.find((g) => g === "MANAGER") ||
    groupIds.find((g) => g === "SALES_REP") ||
    groupIds.find((g) => g === "DESIGN") ||
    groupIds.find((g) => g === "CLEANER") ||
    groupIds[0] ||
    "SALES_REP";

  const assignedRole =
    groupIds.length > 0
      ? groupIds.map((g) => ROLE_GROUP_LABELS[g] || g).join(" / ")
      : ROLE_GROUP_LABELS[primary] || "Remote Team Member";

  const isOpsManager = groupIds.includes("MANAGER");
  const reportingTo = isOpsManager
    ? "Director / Owner (Australia)"
    : "Operations Manager (Nepal)";

  const shiftNorm = (shift || "ANY").toUpperCase();
  const selectedShift =
    shiftNorm === "AM"
      ? "AM Shift (Morning — Aligned with Greater Sydney AEST/AEDT)"
      : shiftNorm === "PM"
        ? "PM Shift (Evening — Aligned with Greater Sydney AEST/AEDT)"
        : "Aligned with Greater Sydney AEST/AEDT operational hours";

  const dutiesKpis =
    ROLE_DEFAULT_KPIS[primary] ||
    "Perform assigned remote operational duties accurately in Squeaky CRM in compliance with all Company KPIs, SLAs, and Master Protocol requirements.";

  return { assignedRole, reportingTo, selectedShift, dutiesKpis };
}

export const CONTRACT_TEMPLATES: Record<
  ContractTemplateId,
  ContractTemplateDefinition
> = {
  STANDARD: {
    id: "STANDARD",
    label: "Cleaner Agreement (Standard)",
    shortLabel: "Cleaner Standard",
    description:
      "Basic cleaner & subcontractor agreement for sales and onboarding (16 sections).",
    title: CONTRACT_TITLE,
    subtitle: CONTRACT_SUBTITLE,
    intro: CONTRACT_INTRO,
    partyHeading: "2. The Contractor (Sole Trader / Subcontractor) (\u201CContractor\u201D)",
    idNumberLabel: "ABN",
    requiresAustralianAbn: true,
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
    label: "Cleaner Agreement (Full Legal — NSW)",
    shortLabel: "Cleaner Full NSW",
    description:
      "Detailed NSW subcontractor agreement with 72-Hr guarantee, WHS/EPA & data security (18 sections).",
    title: "INDEPENDENT SUBCONTRACTOR SERVICES AGREEMENT (NSW)",
    subtitle:
      "(Comprehensive 18-Section Agreement — Applicable to ABN Subcontractors)",
    intro: CONTRACT_INTRO,
    partyHeading: "2. The Contractor (Sole Trader / Subcontractor) (\u201CContractor\u201D)",
    idNumberLabel: "ABN",
    requiresAustralianAbn: true,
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
  REMOTE_NEPAL: {
    id: "REMOTE_NEPAL",
    label: "Remote Staff & Role Agreement (Nepal Team)",
    shortLabel: "Remote Staff & Role",
    description:
      "Combined Master Remote Staff Agreement + Schedule A Role & KPI Agreement (Admin & Developer only).",
    title: "MASTER REMOTE STAFF & ROLE AGREEMENT (NEPAL TEAM)",
    subtitle:
      "Greater Sydney, New South Wales, Australia — Remote Nepal Engagement & Schedule A Role Appointment",
    intro:
      "This Master Remote Staff & Role Agreement (\u201CAgreement\u201D), including Schedule A Role Appointment, is entered into on:",
    keyNotice:
      "KEY NOTICE: This combined Remote Staff & Role Agreement is drafted strictly for the Company\u2019s operational protection. The Employee operates exclusively from Nepal and holds NO Australian employment entitlements. A 3-month probation applies, the Company may dismiss the Employee immediately at any time for failing to meet KPIs, and internal information may NOT be shared with anyone\u2014including other team members.",
    partyHeading: "2. The Employee (Remote — Nepal) (\u201CEmployee\u201D)",
    idNumberLabel: "Citizenship / PAN / ID No.",
    requiresAustralianAbn: false,
    sectionCount:
      REMOTE_NEPAL_CONTRACT_SECTIONS.length + ROLE_AGREEMENT_SECTIONS.length,
    sections: [...REMOTE_NEPAL_CONTRACT_SECTIONS, ...ROLE_AGREEMENT_SECTIONS],
    acceptanceCheckboxes: {
      understanding:
        "I have read, understood, and unconditionally accepted all sections of this Master Remote Staff Agreement together with Schedule A (Role, Shift & KPI Appointment).",
      independent:
        "I acknowledge that I operate exclusively from Nepal, hold NO Australian employment entitlements, am subject to a 3-month probation period, and am solely responsible for my local Nepal tax/PAN compliance, hardware, internet, and power backup.",
      terms:
        "I agree that I may be dismissed anytime for KPI failure, must provide 7 days\u2019 written notice upon resignation, and must NOT share any internal Company information with anyone\u2014including other team members.",
    },
  },
  ROLE_AGREEMENT: {
    id: "ROLE_AGREEMENT",
    label: "Role Agreement (Nepal Team)",
    shortLabel: "Role Agreement",
    description:
      "Role, shift & KPI appointment agreement sent from Admin → Staff Directory.",
    title: "SCHEDULE A \u2014 ROLE AGREEMENT & APPOINTMENT FORM (NEPAL TEAM)",
    subtitle:
      "Attaches to and forms part of the Master Remote Employee Agreement (Nepal Team)",
    intro:
      "This Schedule A attaches to and forms part of the Master Remote Employee Agreement (Nepal Team) on:",
    partyHeading: "1. EMPLOYEE & ROLE DETAILS",
    idNumberLabel: "Citizenship / PAN / ID No.",
    requiresAustralianAbn: false,
    sectionCount: 6,
    sections: ROLE_AGREEMENT_SECTIONS,
    acceptanceCheckboxes: {
      understanding:
        "I have read, understood, and accepted this Schedule A Role Agreement together with the Master Remote Employee Agreement (Master Protocol).",
      independent:
        "I acknowledge the mandatory 3-month probation period, remote Nepal status (no Australian employee entitlements), and assigned reporting line & shift.",
      terms:
        "I accept the anytime KPI dismissal rights, strict zero-sharing secrecy policy (even with other team members), and 7-day written resignation notice.",
    },
  },
};

export function normalizeContractTemplateId(
  value: unknown
): ContractTemplateId {
  const v = String(value || "").trim().toUpperCase();
  if (v === "REMOTE_NEPAL") return "REMOTE_NEPAL";
  if (v === "ROLE_AGREEMENT") return "ROLE_AGREEMENT";
  if (v === "STANDARD") return "STANDARD";
  return "COMPREHENSIVE";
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
  roleSchedule?: RoleScheduleDetails;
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

export function validateContractForm(
  v: ContractFormValues,
  templateType?: string | null
): ContractFieldErrors {
  const tpl = getContractTemplate(templateType);
  const e: ContractFieldErrors = {};

  if (v.fullLegalName.length < 3) e.fullLegalName = "Full legal name is required.";
  if (tpl.requiresAustralianAbn) {
    if (!isValidAbn(v.abn)) e.abn = "Enter a valid 11-digit ABN.";
  } else {
    if (v.abn.length < 4)
      e.abn = "Enter a valid Citizenship, PAN, or Government ID number.";
  }
  if (v.address.length < 5) e.address = "Full residential address is required.";
  if (v.phone.replace(/\D/g, "").length < 8) e.phone = "Enter a valid phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = "Enter a valid email address.";

  if (v.emergencyPhone && v.emergencyPhone.replace(/\D/g, "").length < 8)
    e.emergencyPhone = "Enter a valid emergency phone number.";

  if (tpl.requiresAustralianAbn) {
    if (v.bankBsb && !/^\d{6}$/.test(v.bankBsb)) e.bankBsb = "BSB must be 6 digits.";
    if (v.bankAccountNumber && !/^\d{5,9}$/.test(v.bankAccountNumber))
      e.bankAccountNumber = "Account number must be 5\u20139 digits.";
  }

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
