import { eq, sql } from "drizzle-orm";
import type { Database } from "./index";
import { sequences } from "./schema";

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
  | "CONTRACT";

const DEFAULTS: Record<SequenceKey, { prefix: string; padLength: number }> = {
  USER: { prefix: "USR-", padLength: 3 },
  CODE_DEVELOPER: { prefix: "DEV-", padLength: 3 },
  CODE_OWNER: { prefix: "OWN-", padLength: 3 },
  CODE_MANAGER: { prefix: "MGR-", padLength: 3 },
  CODE_SALES: { prefix: "SLS-", padLength: 3 },
  CODE_CLEANER: { prefix: "CLN-", padLength: 3 },
  CODE_DESIGN: { prefix: "DSN-", padLength: 3 },
  LEAD: { prefix: "SK-L", padLength: 3 },
  ACTIVITY: { prefix: "ACT-", padLength: 4 },
  CLEANER: { prefix: "CLN-", padLength: 3 },
  JOB: { prefix: "JOB-", padLength: 3 },
  PAYMENT: { prefix: "PAY-", padLength: 3 },
  AUDIT: { prefix: "AUD-", padLength: 4 },
  DISPATCH_REQ: { prefix: "REQ-", padLength: 3 },
  SERVICE_TYPE: { prefix: "SVC-", padLength: 3 },
  COMMISSION: { prefix: "COM-", padLength: 3 },
  NOTIFICATION: { prefix: "NTF-", padLength: 4 },
  DELETION_REQ: { prefix: "DEL-", padLength: 3 },
  PAYMENT_LINK: { prefix: "PLK-", padLength: 3 },
  JOB_PHOTO: { prefix: "PHO-", padLength: 4 },
  WEB_SEO_TASK: { prefix: "WEB-", padLength: 3 },
  WEB_SEO_COMMENT: { prefix: "WCM-", padLength: 4 },
  WEB_SEO_ATTACHMENT: { prefix: "WAT-", padLength: 4 },
  CONTRACT: { prefix: "CTR-", padLength: 3 },
};

const UNIQUE_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateUniqueId(prefix: string): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  let suffix = "";
  for (let i = 0; i < buf.length; i++) {
    suffix += UNIQUE_ID_ALPHABET[buf[i] % UNIQUE_ID_ALPHABET.length];
  }
  return `${prefix}-${yy}${mm}-${suffix}`;
}

export async function nextRecordId(
  db: Database,
  key: SequenceKey
): Promise<string> {
  if (key === "JOB") {
    return generateUniqueId("JOB");
  }
  if (key === "CONTRACT") {
    return generateUniqueId("CTR");
  }

  const def = DEFAULTS[key];

  await db
    .insert(sequences)
    .values({
      key,
      prefix: def.prefix,
      padLength: def.padLength,
      nextValue: 1,
    })
    .onConflictDoNothing();

  const updated = await db
    .update(sequences)
    .set({ nextValue: sql`${sequences.nextValue} + 1` })
    .where(eq(sequences.key, key))
    .returning();

  const row = updated[0];
  const currentNum = row.nextValue - 1;
  return `${row.prefix}${String(currentNum).padStart(row.padLength, "0")}`;
}
