import type { Database } from "./index";

export type SequenceKey =
  | "USER"
  | "CODE_DEVELOPER"
  | "CODE_OWNER"
  | "CODE_MANAGER"
  | "CODE_SALES"
  | "CODE_CLEANER"
  | "CODE_DESIGN"
  | "LEAD"
  | "ACTIVITY"
  | "CLEANER"
  | "JOB"
  | "PAYMENT"
  | "AUDIT"
  | "DISPATCH_REQ"
  | "SERVICE_TYPE"
  | "COMMISSION"
  | "NOTIFICATION"
  | "DELETION_REQ"
  | "PAYMENT_LINK"
  | "JOB_PHOTO"
  | "WEB_SEO_TASK"
  | "WEB_SEO_COMMENT"
  | "WEB_SEO_ATTACHMENT"
  | "CONTRACT"
  | "JOB_EXTRA_SERVICE"
  | "JOB_REVIEW"
  | "CRM_INVOICE";

const PREFIX_MAP: Record<SequenceKey, { prefix: string; includeDate: boolean }> = {
  USER: { prefix: "USR", includeDate: true },
  CODE_DEVELOPER: { prefix: "DEV", includeDate: false },
  CODE_OWNER: { prefix: "OWN", includeDate: false },
  CODE_MANAGER: { prefix: "MGR", includeDate: false },
  CODE_SALES: { prefix: "SLS", includeDate: false },
  CODE_CLEANER: { prefix: "CLN", includeDate: false },
  CODE_DESIGN: { prefix: "DSN", includeDate: false },
  LEAD: { prefix: "SK-L", includeDate: true },
  ACTIVITY: { prefix: "ACT", includeDate: true },
  CLEANER: { prefix: "CLN", includeDate: true },
  JOB: { prefix: "JOB", includeDate: true },
  PAYMENT: { prefix: "PAY", includeDate: true },
  AUDIT: { prefix: "AUD", includeDate: true },
  DISPATCH_REQ: { prefix: "REQ", includeDate: true },
  SERVICE_TYPE: { prefix: "SVC", includeDate: true },
  COMMISSION: { prefix: "COM", includeDate: true },
  NOTIFICATION: { prefix: "NTF", includeDate: true },
  DELETION_REQ: { prefix: "DEL", includeDate: true },
  PAYMENT_LINK: { prefix: "PLK", includeDate: true },
  JOB_PHOTO: { prefix: "PHO", includeDate: true },
  WEB_SEO_TASK: { prefix: "WEB", includeDate: true },
  WEB_SEO_COMMENT: { prefix: "WCM", includeDate: true },
  WEB_SEO_ATTACHMENT: { prefix: "WAT", includeDate: true },
  CONTRACT: { prefix: "CTR", includeDate: true },
  JOB_EXTRA_SERVICE: { prefix: "EXT", includeDate: true },
  JOB_REVIEW: { prefix: "REV", includeDate: true },
  CRM_INVOICE: { prefix: "CINV", includeDate: true },
};

// Unambiguous uppercase alphabet (omits 0, O, 1, I)
const UNIQUE_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 6): string {
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    out += UNIQUE_ID_ALPHABET[buf[i] % UNIQUE_ID_ALPHABET.length];
  }
  return out;
}

/**
 * Generates a cryptographically random, globally unique, non-sequential ID
 * for every record type in the CRM (e.g. SK-L-2612-7K4M9X, JOB-2612-8P3K9M,
 * CTR-2612-4N8W2Q, PAY-2612-5R9T3H, SLS-7K4M9X).
 */
export async function nextRecordId(
  _db: Database,
  key: SequenceKey
): Promise<string> {
  const { prefix, includeDate } = PREFIX_MAP[key];
  const suffix = randomCode(6);
  if (!includeDate) {
    return `${prefix}-${suffix}`;
  }
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix}-${yy}${mm}-${suffix}`;
}
