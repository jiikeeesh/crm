import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import { auditLogs, userGroups } from "@/db/schema";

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
      | "CONTRACT"
      | "SUBSCRIPTION"
      | "REFUND";
    entityId: string;
    details: Record<string, unknown>;
  }
) {
  // Hidden DEVELOPER actions are never logged into the visible audit trail
  const isDev = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(
      and(
        eq(userGroups.userId, params.actorId),
        eq(userGroups.groupId, "DEVELOPER")
      )
    )
    .limit(1);
  if (isDev.length > 0) return;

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
