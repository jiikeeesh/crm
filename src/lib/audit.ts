import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { auditLogs } from "@/db/schema";

export async function logAudit(
  db: Database,
  params: {
    actorId: string;
    action: string;
    entityType:
      | "LEAD"
      | "JOB"
      | "PAYMENT"
      | "CLEANER"
      | "USER"
      | "GROUP"
      | "WEB_SEO_TASK"
      | "CONTRACT";
    entityId: string;
    details: Record<string, unknown>;
  }
) {
  const id = await nextRecordId(db, "AUDIT");
  await db.insert(auditLogs).values({
    id,
    actorId: params.actorId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: JSON.stringify(params.details),
    createdAt: new Date().toISOString(),
  });
}
