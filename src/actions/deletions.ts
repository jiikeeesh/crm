"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  auditLogs,
  cleaners,
  commissionEntries,
  commissionRules,
  deletionRequests,
  jobDispatchRequests,
  jobPhotos,
  jobs,
  leadActivities,
  leads,
  notifications,
  payments,
  userGroups,
  users,
  webSeoTasks,
} from "@/db/schema";
import { requirePermission, requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";

export type DeletableEntityType = "LEAD" | "JOB" | "USER";

async function notifyOwnersOnly(
  db: Database,
  params: {
    eventType: string;
    title: string;
    message: string;
    entityType: string;
    entityId: string;
  }
) {
  const rows = await db
    .select({ userId: userGroups.userId })
    .from(userGroups)
    .where(eq(userGroups.groupId, "OWNER"));
  for (const r of rows) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: r.userId,
      ...params,
    });
  }
}

async function executeEntityDelete(
  db: Database,
  actorId: string,
  entityType: DeletableEntityType,
  entityId: string
): Promise<string> {
  if (entityType === "JOB") {
    const existing = (
      await db.select().from(jobs).where(eq(jobs.id, entityId)).limit(1)
    )[0];
    if (!existing) throw new Error("Job not found.");

    // Delete any R2 photo objects for this job before cascade-deleting D1 rows
    const photosToClean = await db
      .select({ r2Key: jobPhotos.r2Key })
      .from(jobPhotos)
      .where(eq(jobPhotos.jobId, entityId));
    if (photosToClean.length > 0) {
      try {
        const { env } = await getCloudflareContext({ async: true });
        await env.PHOTOS.delete(photosToClean.map((p) => p.r2Key));
      } catch {
        // Best-effort R2 cleanup
      }
    }

    // Preserve locked payment ledger rows by detaching jobId FK
    await db
      .update(payments)
      .set({ jobId: null })
      .where(eq(payments.jobId, entityId));
    await db
      .delete(commissionEntries)
      .where(eq(commissionEntries.jobId, entityId));
    await db
      .delete(jobDispatchRequests)
      .where(eq(jobDispatchRequests.jobId, entityId));
    await db.delete(jobs).where(eq(jobs.id, entityId));

    await logAudit(db, {
      actorId,
      action: "JOB_DELETED",
      entityType: "JOB",
      entityId,
      details: { leadId: existing.leadId, serviceType: existing.serviceType },
    });
    return "/jobs";
  }

  if (entityType === "LEAD") {
    const existing = (
      await db.select().from(leads).where(eq(leads.id, entityId)).limit(1)
    )[0];
    if (!existing) throw new Error("Lead not found.");

    // Clean up linked job if one exists
    const linkedJobs = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(eq(jobs.leadId, entityId));

    for (const j of linkedJobs) {
      const photosToClean = await db
        .select({ r2Key: jobPhotos.r2Key })
        .from(jobPhotos)
        .where(eq(jobPhotos.jobId, j.id));
      if (photosToClean.length > 0) {
        try {
          const { env } = await getCloudflareContext({ async: true });
          await env.PHOTOS.delete(photosToClean.map((p) => p.r2Key));
        } catch {
          // Best-effort R2 cleanup
        }
      }
      await db
        .update(payments)
        .set({ jobId: null })
        .where(eq(payments.jobId, j.id));
      await db
        .delete(commissionEntries)
        .where(eq(commissionEntries.jobId, j.id));
      await db
        .delete(jobDispatchRequests)
        .where(eq(jobDispatchRequests.jobId, j.id));
      await db.delete(jobs).where(eq(jobs.id, j.id));
    }

    await db
      .update(payments)
      .set({ leadId: null })
      .where(eq(payments.leadId, entityId));
    await db
      .delete(commissionEntries)
      .where(eq(commissionEntries.leadId, entityId));
    await db.delete(leadActivities).where(eq(leadActivities.leadId, entityId));
    await db.delete(leads).where(eq(leads.id, entityId));

    await logAudit(db, {
      actorId,
      action: "LEAD_DELETED",
      entityType: "LEAD",
      entityId,
      details: { customerName: existing.customerName, phone: existing.phone },
    });
    return "/leads";
  }

  // USER deletion (cannot delete self)
  if (entityId === actorId) {
    throw new Error("You cannot delete your own active Owner account.");
  }

  const targetUser = (
    await db.select().from(users).where(eq(users.id, entityId)).limit(1)
  )[0];
  if (!targetUser) throw new Error("User not found.");

  // Hidden DEVELOPER role accounts cannot be deleted by non-developers
  const [targetUserGroups, actorUserGroups] = await Promise.all([
    db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(eq(userGroups.userId, entityId)),
    db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(eq(userGroups.userId, actorId)),
  ]);
  const actorIsDeveloper = actorUserGroups.some(
    (g) => g.groupId === "DEVELOPER"
  );
  if (
    targetUserGroups.some((g) => g.groupId === "DEVELOPER") &&
    !actorIsDeveloper
  ) {
    throw new Error("User not found.");
  }

  // Safely reassign required FKs to the Owner performing the deletion and nullify optional FKs
  await db
    .update(leads)
    .set({ leadOwnerId: actorId })
    .where(eq(leads.leadOwnerId, entityId));
  await db
    .update(leads)
    .set({ convertedById: null })
    .where(eq(leads.convertedById, entityId));
  await db
    .update(leads)
    .set({ assistedById: null })
    .where(eq(leads.assistedById, entityId));
  await db
    .update(leads)
    .set({ depositVerifiedById: null })
    .where(eq(leads.depositVerifiedById, entityId));
  await db
    .update(webSeoTasks)
    .set({ assignedToId: null })
    .where(eq(webSeoTasks.assignedToId, entityId));

  await db
    .update(leadActivities)
    .set({ authorId: actorId })
    .where(eq(leadActivities.authorId, entityId));

  await db
    .update(cleaners)
    .set({ userId: null })
    .where(eq(cleaners.userId, entityId));

  await db
    .update(jobs)
    .set({ cleanerNotifiedById: null })
    .where(eq(jobs.cleanerNotifiedById, entityId));
  await db
    .update(jobs)
    .set({ offeredById: null })
    .where(eq(jobs.offeredById, entityId));

  await db
    .update(jobDispatchRequests)
    .set({ requestedById: actorId })
    .where(eq(jobDispatchRequests.requestedById, entityId));
  await db
    .update(jobDispatchRequests)
    .set({ handledById: null })
    .where(eq(jobDispatchRequests.handledById, entityId));

  await db
    .update(payments)
    .set({ recordedById: actorId })
    .where(eq(payments.recordedById, entityId));
  await db
    .update(payments)
    .set({ handoverVerifiedById: null })
    .where(eq(payments.handoverVerifiedById, entityId));

  await db
    .update(commissionRules)
    .set({ approvedById: null })
    .where(eq(commissionRules.approvedById, entityId));
  await db
    .update(commissionEntries)
    .set({ userId: actorId })
    .where(eq(commissionEntries.userId, entityId));
  await db
    .update(commissionEntries)
    .set({ paidById: null })
    .where(eq(commissionEntries.paidById, entityId));

  await db
    .update(notifications)
    .set({ recipientUserId: null })
    .where(eq(notifications.recipientUserId, entityId));

  await db
    .update(deletionRequests)
    .set({ requestedById: actorId })
    .where(eq(deletionRequests.requestedById, entityId));
  await db
    .update(deletionRequests)
    .set({ reviewedById: null })
    .where(eq(deletionRequests.reviewedById, entityId));

  await db
    .update(jobPhotos)
    .set({ uploadedById: actorId })
    .where(eq(jobPhotos.uploadedById, entityId));

  await db
    .update(auditLogs)
    .set({ actorId })
    .where(eq(auditLogs.actorId, entityId));

  await db.delete(userGroups).where(eq(userGroups.userId, entityId));
  await db.delete(users).where(eq(users.id, entityId));

  await logAudit(db, {
    actorId,
    action: "USER_DELETED",
    entityType: "USER",
    entityId,
    details: { email: targetUser.email, name: targetUser.name },
  });

  return "/admin";
}

// 1. Admin (OWNER) directly deletes a Lead, Job, or User
export async function directDeleteRecordAction(formData: FormData) {
  const actor = await requirePermission("records:delete");
  const db = await getDb();

  const entityType = String(formData.get("entityType") || "").trim() as DeletableEntityType;
  const entityId = String(formData.get("entityId") || "").trim();
  const shouldRedirect = formData.get("redirectAfter") === "true";

  if (!["LEAD", "JOB", "USER"].includes(entityType) || !entityId) {
    throw new Error("Valid entity type and ID are required.");
  }

  const targetPath = await executeEntityDelete(db, actor.id, entityType, entityId);

  revalidatePath("/leads");
  revalidatePath("/jobs");
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/finance");

  if (shouldRedirect) {
    redirect(targetPath);
  }
}

// 2. Manager requests Owner to delete Lead/Job/User; Sales Rep requests Manager/Owner to delete Lead
export async function requestDeletionAction(formData: FormData) {
  const actor = await requireUser();
  const db = await getDb();

  const entityType = String(formData.get("entityType") || "").trim() as DeletableEntityType;
  const entityId = String(formData.get("entityId") || "").trim();
  const entityLabel = String(formData.get("entityLabel") || entityId).trim();
  const reason = String(formData.get("reason") || "").trim();

  if (!["LEAD", "JOB", "USER"].includes(entityType) || !entityId) {
    throw new Error("Invalid deletion request target.");
  }
  if (reason.length < 3) {
    throw new Error("Please provide a reason for the deletion request.");
  }

  if (entityType === "LEAD") {
    if (!hasPermission(actor, "delete:request_lead")) {
      throw new Error("Forbidden: you cannot request lead deletion.");
    }
  } else {
    if (!hasPermission(actor, "delete:request_all")) {
      throw new Error(
        "Forbidden: only Managers can request Job or User deletion."
      );
    }
  }

  const isSalesRep =
    actor.groups.includes("SALES_REP") &&
    !actor.groups.includes("MANAGER") &&
    !actor.groups.includes("OWNER");
  const targetRole =
    isSalesRep && entityType === "LEAD" ? "MANAGER_OR_OWNER" : "OWNER";

  const reqId = await nextRecordId(db, "DELETION_REQ");
  const now = new Date().toISOString();

  await db.insert(deletionRequests).values({
    id: reqId,
    entityType,
    entityId,
    entityLabel,
    requestedById: actor.id,
    targetRole,
    reason,
    status: "PENDING",
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "DELETION_REQUESTED",
    entityType,
    entityId,
    details: { requestId: reqId, targetRole, reason },
  });

  if (targetRole === "MANAGER_OR_OWNER") {
    await notifyManagersAndOwners(db, {
      eventType: "DELETION_REQUEST",
      title: `Delete Lead Request (${reqId}): ${entityLabel}`,
      message: `${actor.name} requested deletion of ${entityLabel}. Reason: "${reason}".`,
      entityType,
      entityId,
    });
  } else {
    await notifyOwnersOnly(db, {
      eventType: "DELETION_REQUEST",
      title: `Delete ${entityType} Request (${reqId}): ${entityLabel}`,
      message: `${actor.name} requested Owner approval to delete ${entityLabel}. Reason: "${reason}".`,
      entityType,
      entityId,
    });
  }

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
  if (entityType === "LEAD") revalidatePath(`/leads/${entityId}`);
  if (entityType === "JOB") revalidatePath(`/jobs/${entityId}`);
}

// 3. Owner approves & deletes (or rejects); Manager can reject or escalate Sales Rep lead requests
export async function reviewDeletionRequestAction(formData: FormData) {
  const actor = await requireUser();
  const db = await getDb();

  const requestId = String(formData.get("requestId") || "").trim();
  const decision = String(formData.get("decision") || "").trim(); // APPROVE | REJECT | ESCALATE

  const req = (
    await db
      .select()
      .from(deletionRequests)
      .where(eq(deletionRequests.id, requestId))
      .limit(1)
  )[0];
  if (!req) throw new Error("Deletion request not found.");
  if (req.status !== "PENDING") {
    throw new Error("This deletion request has already been processed.");
  }

  const now = new Date().toISOString();

  if (decision === "APPROVE") {
    // Only Owner/Admin can execute actual deletion
    if (!hasPermission(actor, "records:delete")) {
      throw new Error(
        "Forbidden: only Admin/Owner can approve and permanently delete records."
      );
    }

    await executeEntityDelete(
      db,
      actor.id,
      req.entityType as DeletableEntityType,
      req.entityId
    );

    await db
      .update(deletionRequests)
      .set({
        status: "APPROVED",
        reviewedById: actor.id,
        reviewedAt: now,
      })
      .where(eq(deletionRequests.id, requestId));

    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: req.requestedById,
      eventType: "DELETION_APPROVED",
      title: `Deletion Approved (${req.id}): ${req.entityLabel}`,
      message: `${actor.name} approved and permanently deleted ${req.entityLabel}.`,
      entityType: req.entityType,
      entityId: req.entityId,
    });
  } else if (decision === "ESCALATE") {
    if (!hasPermission(actor, "delete:request_all")) {
      throw new Error("Forbidden: only Managers can escalate deletion requests.");
    }
    await db
      .update(deletionRequests)
      .set({ targetRole: "OWNER" })
      .where(eq(deletionRequests.id, requestId));

    await notifyOwnersOnly(db, {
      eventType: "DELETION_REQUEST",
      title: `Escalated Delete Request (${req.id}): ${req.entityLabel}`,
      message: `Manager ${actor.name} escalated deletion request for ${req.entityLabel} to Owner. Reason: "${req.reason}".`,
      entityType: req.entityType,
      entityId: req.entityId,
    });
  } else if (decision === "REJECT") {
    const canReject =
      hasPermission(actor, "records:delete") ||
      (hasPermission(actor, "delete:request_all") && req.entityType === "LEAD");
    if (!canReject) {
      throw new Error("Forbidden: you cannot reject this deletion request.");
    }

    await db
      .update(deletionRequests)
      .set({
        status: "REJECTED",
        reviewedById: actor.id,
        reviewedAt: now,
      })
      .where(eq(deletionRequests.id, requestId));

    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: req.requestedById,
      eventType: "DELETION_REJECTED",
      title: `Deletion Rejected (${req.id}): ${req.entityLabel}`,
      message: `${actor.name} rejected your request to delete ${req.entityLabel}.`,
      entityType: req.entityType,
      entityId: req.entityId,
    });
  } else {
    throw new Error("Invalid decision.");
  }

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/leads");
  revalidatePath("/jobs");
  revalidatePath("/notifications");
}

/**
 * Bulk-deletes multiple leads in one operation.
 * Strictly gated by the `leads:bulk_delete` RBAC permission (Developer only by default,
 * configurable in Settings → Approvals & Roles).
 */
export async function bulkDeleteLeadsSafeAction(
  formData: FormData
): Promise<{ ok: boolean; deletedCount?: number; error?: string }> {
  try {
    const actor = await requirePermission("leads:bulk_delete");
    const db = await getDb();

    const ids = Array.from(
      new Set(
        String(formData.get("leadIds") || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    if (ids.length === 0) {
      return { ok: false, error: "No leads selected for deletion." };
    }

    let deletedCount = 0;
    for (const leadId of ids) {
      try {
        await executeEntityDelete(db, actor.id, "LEAD", leadId);
        deletedCount++;
      } catch {
        // Skip already-deleted rows and continue deleting remaining selected leads
      }
    }

    revalidatePath("/leads");
    revalidatePath("/jobs");
    revalidatePath("/dashboard");
    revalidatePath("/sales");
    revalidatePath("/finance");
    revalidatePath("/admin");

    return { ok: true, deletedCount };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not delete selected leads.",
    };
  }
}
