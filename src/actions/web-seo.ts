"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  userGroups,
  users,
  webSeoAttachments,
  webSeoComments,
  webSeoTasks,
} from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { sendNotification, sendStaffTaskAssignedEmail } from "@/lib/notifications";

const VALID_CATEGORIES = ["WEBSITE", "SEO", "BOTH"] as const;
const VALID_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
const VALID_STATUSES = ["TODO", "IN_PROGRESS", "REVIEW", "COMPLETED"] as const;

async function assertValidWebSeoAssignee(
  db: Awaited<ReturnType<typeof getDb>>,
  assignedToId: string | null
): Promise<string | null> {
  if (!assignedToId) return null;

  const [targetUser, eligibleMembership] = await Promise.all([
    db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, assignedToId))
      .limit(1),
    db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(
        and(
          eq(userGroups.userId, assignedToId),
          inArray(userGroups.groupId, ["MANAGER", "DESIGN"])
        )
      )
      .limit(1),
  ]);

  if (
    !targetUser[0] ||
    !targetUser[0].isActive ||
    eligibleMembership.length === 0
  ) {
    throw new Error(
      "Only active staff members with the MANAGER or DESIGN role can be assigned to Website & SEO tasks."
    );
  }
  return assignedToId;
}

async function notifyWebSeoParticipants(
  db: Awaited<ReturnType<typeof getDb>>,
  actorId: string,
  params: {
    eventType: string;
    title: string;
    message: string;
    entityId: string;
    involvedUserIds: (string | null | undefined)[];
  }
) {
  const uniqueRecipientIds = Array.from(
    new Set(params.involvedUserIds.filter((uid): uid is string => Boolean(uid)))
  ).filter((uid) => uid !== actorId);

  for (const uid of uniqueRecipientIds) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: uid,
      eventType: params.eventType,
      title: params.title,
      message: params.message,
      entityType: "WEB_SEO_TASK",
      entityId: params.entityId,
    });
  }
}

export async function createWebSeoTaskAction(formData: FormData) {
  const actor = await requirePermission("websites_seo:manage");
  const db = await getDb();

  const title = String(formData.get("title") || "").trim();
  const categoryRaw = String(formData.get("category") || "WEBSITE").trim();
  const priorityRaw = String(formData.get("priority") || "MEDIUM").trim();
  const pageUrlRaw = String(formData.get("pageUrl") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const dueDate = String(formData.get("dueDate") || "").trim() || null;
  const assignedToIdRaw = String(formData.get("assignedToId") || "").trim() || null;

  if (!title || !description) {
    throw new Error("Task title and description (what needs to be done) are required.");
  }

  const assignedToId = await assertValidWebSeoAssignee(db, assignedToIdRaw);

  const category = (VALID_CATEGORIES as readonly string[]).includes(categoryRaw)
    ? categoryRaw
    : "WEBSITE";
  const priority = (VALID_PRIORITIES as readonly string[]).includes(priorityRaw)
    ? priorityRaw
    : "MEDIUM";
  const pageUrl =
    pageUrlRaw && (pageUrlRaw.startsWith("http://") || pageUrlRaw.startsWith("https://"))
      ? pageUrlRaw
      : pageUrlRaw
        ? `https://${pageUrlRaw}`
        : null;

  const taskId = await nextRecordId(db, "WEB_SEO_TASK");
  const now = new Date().toISOString();

  await db.insert(webSeoTasks).values({
    id: taskId,
    title,
    category,
    priority,
    status: "TODO",
    pageUrl,
    description,
    dueDate,
    assignedToId,
    createdById: actor.id,
    createdAt: now,
    updatedAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "WEB_SEO_TASK_CREATED",
    entityType: "WEB_SEO_TASK",
    entityId: taskId,
    details: { title, category, priority, dueDate, pageUrl, assignedToId },
  });

  if (assignedToId && assignedToId !== actor.id) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: assignedToId,
      eventType: "WEB_SEO_ASSIGNED",
      title: `Assigned to You (${category}): ${taskId} — ${title}`,
      message: `${actor.name} assigned "${title}" to you${dueDate ? ` (Due ${dueDate})` : ""}: ${description.slice(0, 140)}`,
      entityType: "WEB_SEO_TASK",
      entityId: taskId,
    });
  }

  // Email assigned Designer/Manager (or all active DESIGN users if unassigned) from no-reply@squeakycrm.com
  if (assignedToId) {
    const assigneeGroups = await db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(eq(userGroups.userId, assignedToId));
    const isDesigner = assigneeGroups.some((g) => g.groupId === "DESIGN");
    await sendStaffTaskAssignedEmail(db, {
      recipientUserId: assignedToId,
      taskType: `New ${category} Task`,
      taskTitle: title,
      taskRef: taskId,
      summary: `[${priority} Priority] ${description.slice(0, 260)}${pageUrl ? ` • URL: ${pageUrl}` : ""}`,
      scheduleOrDue: dueDate ? `Due ${dueDate}` : null,
      assignedBy: actor.name,
      directPath: isDesigner ? "/designer" : "/websites-seo",
      ctaLabel: "Open Task in CRM",
      entityType: "WEB_SEO_TASK",
      entityId: taskId,
    });
  } else {
    const designMembers = await db
      .select({ userId: userGroups.userId })
      .from(userGroups)
      .where(eq(userGroups.groupId, "DESIGN"));
    const designIds = Array.from(new Set(designMembers.map((m) => m.userId)));
    for (const uid of designIds) {
      await sendStaffTaskAssignedEmail(db, {
        recipientUserId: uid,
        taskType: `New ${category} Task`,
        taskTitle: title,
        taskRef: taskId,
        summary: `[${priority} Priority] ${description.slice(0, 260)}${pageUrl ? ` • URL: ${pageUrl}` : ""}`,
        scheduleOrDue: dueDate ? `Due ${dueDate}` : null,
        assignedBy: actor.name,
        directPath: "/designer",
        ctaLabel: "Open Designer Dashboard",
        entityType: "WEB_SEO_TASK",
        entityId: taskId,
      });
    }
  }

  revalidatePath("/websites-seo");
  revalidatePath("/designer");
  revalidatePath("/notifications");
}

export async function updateWebSeoTaskStatusAction(formData: FormData) {
  const actor = await requirePermission("websites_seo:manage");
  const db = await getDb();

  const taskId = String(formData.get("taskId") || "").trim();
  const statusRaw = String(formData.get("status") || "").trim();
  const dueDateRaw = formData.get("dueDate");
  const assignedToIdRaw = formData.get("assignedToId");

  if (!taskId || !(VALID_STATUSES as readonly string[]).includes(statusRaw)) {
    throw new Error("Valid task ID and status are required.");
  }

  const existing = (
    await db
      .select()
      .from(webSeoTasks)
      .where(eq(webSeoTasks.id, taskId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Task not found.");
  if (existing.status === "COMPLETED") {
    throw new Error(
      "This task is completed and locked. Please open a new Website & SEO job for any further changes."
    );
  }

  const nextDueDate =
    dueDateRaw !== null ? String(dueDateRaw).trim() || null : existing.dueDate;
  const nextAssignedToId =
    assignedToIdRaw !== null
      ? await assertValidWebSeoAssignee(
          db,
          String(assignedToIdRaw).trim() || null
        )
      : existing.assignedToId;
  const now = new Date().toISOString();

  await db
    .update(webSeoTasks)
    .set({
      status: statusRaw,
      dueDate: nextDueDate,
      assignedToId: nextAssignedToId,
      updatedAt: now,
    })
    .where(eq(webSeoTasks.id, taskId));

  await logAudit(db, {
    actorId: actor.id,
    action: "WEB_SEO_TASK_UPDATED",
    entityType: "WEB_SEO_TASK",
    entityId: taskId,
    details: {
      fromStatus: existing.status,
      toStatus: statusRaw,
      dueDate: nextDueDate,
      assignedToId: nextAssignedToId,
    },
  });

  if (
    nextAssignedToId &&
    nextAssignedToId !== existing.assignedToId &&
    nextAssignedToId !== actor.id
  ) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: nextAssignedToId,
      eventType: "WEB_SEO_ASSIGNED",
      title: `Website & SEO Task Assigned to You: ${taskId}`,
      message: `${actor.name} assigned "${existing.title}" to you${nextDueDate ? ` (Due ${nextDueDate})` : ""}.`,
      entityType: "WEB_SEO_TASK",
      entityId: taskId,
    });
  }

  if (statusRaw !== existing.status) {
    await notifyWebSeoParticipants(db, actor.id, {
      eventType: "WEB_SEO_TASK_UPDATE",
      title: `${taskId} moved to ${statusRaw.replaceAll("_", " ")}`,
      message: `${actor.name} updated "${existing.title}" from ${existing.status.replaceAll("_", " ")} to ${statusRaw.replaceAll("_", " ")}.`,
      entityId: taskId,
      involvedUserIds: [existing.createdById, nextAssignedToId],
    });
  }

  revalidatePath("/websites-seo");
  revalidatePath("/designer");
  revalidatePath("/notifications");
}

export async function addWebSeoCommentAction(formData: FormData) {
  const actor = await requirePermission("websites_seo:manage");
  const db = await getDb();

  const taskId = String(formData.get("taskId") || "").trim();
  const comment = String(formData.get("comment") || "").trim();

  if (!taskId || !comment) {
    throw new Error("Comment text is required.");
  }

  const existing = (
    await db
      .select()
      .from(webSeoTasks)
      .where(eq(webSeoTasks.id, taskId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Task not found.");
  if (existing.status === "COMPLETED") {
    throw new Error(
      "Comments are locked because this task is completed. Please open a new Website & SEO job for further follow-ups."
    );
  }

  const commentId = await nextRecordId(db, "WEB_SEO_COMMENT");
  const now = new Date().toISOString();

  await db.insert(webSeoComments).values({
    id: commentId,
    taskId,
    authorId: actor.id,
    comment,
    createdAt: now,
  });

  await db
    .update(webSeoTasks)
    .set({ updatedAt: now })
    .where(eq(webSeoTasks.id, taskId));

  await notifyWebSeoParticipants(db, actor.id, {
    eventType: "WEB_SEO_COMMENT",
    title: `Follow-Up on ${taskId}: ${existing.title}`,
    message: `${actor.name}: ${comment.slice(0, 160)}`,
    entityId: taskId,
    involvedUserIds: [existing.createdById, existing.assignedToId],
  });

  revalidatePath("/websites-seo");
  revalidatePath("/designer");
  revalidatePath("/notifications");
}

export async function deleteWebSeoTaskAction(formData: FormData) {
  const actor = await requirePermission("records:delete");
  const db = await getDb();

  const taskId = String(formData.get("taskId") || "").trim();
  if (!taskId) throw new Error("Task ID is required.");

  const existing = (
    await db
      .select()
      .from(webSeoTasks)
      .where(eq(webSeoTasks.id, taskId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Task not found.");

  // Delete R2 attachment objects before removing DB rows
  const taskAtts = await db
    .select({ r2Key: webSeoAttachments.r2Key })
    .from(webSeoAttachments)
    .where(eq(webSeoAttachments.taskId, taskId));
  if (taskAtts.length > 0) {
    try {
      const { env } = await getCloudflareContext({ async: true });
      if (env.PHOTOS) {
        await Promise.all(taskAtts.map((a) => env.PHOTOS.delete(a.r2Key)));
      }
    } catch {
      // ignore R2 cleanup errors so task deletion still succeeds
    }
  }

  await db.delete(webSeoTasks).where(eq(webSeoTasks.id, taskId));

  await logAudit(db, {
    actorId: actor.id,
    action: "WEB_SEO_TASK_DELETED",
    entityType: "WEB_SEO_TASK",
    entityId: taskId,
    details: { title: existing.title },
  });

  revalidatePath("/websites-seo");
  revalidatePath("/designer");
}
