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

  if (v.emergencyName.length < 2) e.emergencyName = "Emergency contact name is required.";
  if (v.emergencyRelationship.length < 2)
    e.emergencyRelationship = "Relationship is required.";
  if (v.emergencyPhone.replace(/\D/g, "").length < 8)
    e.emergencyPhone = "Enter a valid emergency phone number.";

  if (v.bankAccountName.length < 2) e.bankAccountName = "Account name is required.";
  if (!/^\d{6}$/.test(v.bankBsb)) e.bankBsb = "BSB must be 6 digits.";
  if (!/^\d{5,9}$/.test(v.bankAccountNumber))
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
