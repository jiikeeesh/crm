"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId, type SequenceKey } from "@/db/ids";
import {
  cleaners,
  commissionRules,
  notifications,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { hashPassword, requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { invalidateServiceTypesCache } from "@/lib/cache";
import { generateTemporaryPassword } from "@/lib/password";
import { sendNotification } from "@/lib/notifications";
import { buildTemporaryPasswordEmail } from "@/lib/titan-smtp";
import type { GroupId } from "@/lib/rbac";

const ALL_GROUP_IDS: GroupId[] = [
  "DEVELOPER",
  "OWNER",
  "MANAGER",
  "SALES_REP",
  "CLEANER",
  "DESIGN",
];

const PUBLIC_GROUP_IDS: Exclude<GroupId, "DEVELOPER">[] = [
  "OWNER",
  "MANAGER",
  "SALES_REP",
  "CLEANER",
  "DESIGN",
];

const ROLE_CODE_SEQUENCE: Record<GroupId, SequenceKey> = {
  DEVELOPER: "CODE_DEVELOPER",
  OWNER: "CODE_OWNER",
  MANAGER: "CODE_MANAGER",
  SALES_REP: "CODE_SALES",
  CLEANER: "CODE_CLEANER",
  DESIGN: "CODE_DESIGN",
};

interface CreateUserActionState {
  error?: string;
  created?: {
    userId: string;
    name: string;
    email: string;
    username: string;
    staffCode: string;
    temporaryPassword: string;
    emailStatus: string;
    emailResponse: string | null;
  };
}

export async function createUserAction(
  _prevState: CreateUserActionState | undefined,
  formData: FormData
): Promise<CreateUserActionState> {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const name = String(formData.get("name") || "").trim();
  const usernameInput = String(formData.get("username") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const phone = String(formData.get("phone") || "").trim().slice(0, 40) || null;
  const commissionRate = Number(formData.get("commissionRate") || 0.1);
  const groupId = String(formData.get("groupId") || "SALES_REP").trim() as GroupId;
  const shiftRaw = String(formData.get("shift") || "ANY").trim().toUpperCase();
  const shift = shiftRaw === "AM" || shiftRaw === "PM" ? shiftRaw : "ANY";
  const actorIsDeveloper = actor.groups.includes("DEVELOPER");
  const allowedGroups: readonly GroupId[] = actorIsDeveloper
    ? ALL_GROUP_IDS
    : PUBLIC_GROUP_IDS;

  if (!name || !email) {
    return { error: "Name and email are required." };
  }
  if (!allowedGroups.includes(groupId)) {
    return { error: "Invalid role group." };
  }

  const userId = await nextRecordId(db, "USER");
  const staffCode = await nextRecordId(db, ROLE_CODE_SEQUENCE[groupId]);
  const username =
    usernameInput ||
    email
      .split("@")[0]
      .replace(/[^a-z0-9._-]/g, "") +
      "_" +
      staffCode.slice(-3);

  // Always generate a random temporary password and force password change on first login
  const temporaryPassword = generateTemporaryPassword(12);
  const passwordHash = await hashPassword(temporaryPassword);
  const now = new Date().toISOString();

  try {
    await db.insert(users).values({
      id: userId,
      staffCode,
      username,
      name,
      email,
      phone,
      passwordHash,
      mustChangePassword: true,
      shift,
      commissionRate: Number.isFinite(commissionRate) ? commissionRate : 0.1,
      isActive: true,
      createdAt: now,
    });
  } catch (err) {
    return {
      error:
        err instanceof Error && err.message.includes("UNIQUE")
          ? "A user with that email or username already exists."
          : "Could not create user account.",
    };
  }

  await db.insert(userGroups).values({ userId, groupId });

  if (groupId === "CLEANER") {
    const cleanerId = await nextRecordId(db, "CLEANER");
    await db.insert(cleaners).values({
      id: cleanerId,
      userId,
      name,
      phone: phone || "Pending phone",
      email,
      serviceAreas: "All Areas",
      availability: "Mon-Sat",
      agreedRate: 35,
      rateType: "PERCENTAGE",
      isActive: true,
      notes: `Auto-created with CLEANER login (${staffCode})`,
      createdAt: now,
    });
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_CREATED",
    entityType: "USER",
    entityId: userId,
    details: {
      staffCode,
      username,
      email,
      name,
      groupId,
      shift,
      commissionRate,
      mustChangePassword: true,
    },
  });

  // Send welcome email with Name, Username, Email, Staff Code & Password via Titan SMTP
  const emailContent = buildTemporaryPasswordEmail({
    name,
    email,
    username,
    staffCode,
    temporaryPassword,
    reason: "NEW_ACCOUNT",
  });
  const notifId = await sendNotification(db, {
    channel: "EMAIL",
    recipientUserId: userId,
    recipientContact: email,
    eventType: "USER_TEMP_PASSWORD",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "USER",
    entityId: userId,
  });

  const notifRow = (
    await db
      .select({
        status: notifications.status,
        providerResponse: notifications.providerResponse,
      })
      .from(notifications)
      .where(eq(notifications.id, notifId))
      .limit(1)
  )[0];

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");

  return {
    created: {
      userId,
      name,
      email,
      username,
      staffCode,
      temporaryPassword,
      emailStatus: notifRow?.status || "QUEUED",
      emailResponse: notifRow?.providerResponse || null,
    },
  };
}

interface ResetPasswordActionState {
  error?: string;
  reset?: {
    userId: string;
    name: string;
    email: string;
    staffCode: string | null;
    temporaryPassword: string;
  };
}

/**
 * Only OWNER and MANAGER (permission: users:reset_password) can reset a user's password.
 * Generates a random temporary password and requires the user to change it on next login.
 */
export async function resetUserPasswordAction(
  _prevState: ResetPasswordActionState | undefined,
  formData: FormData
): Promise<ResetPasswordActionState> {
  const actor = await requirePermission("users:reset_password");
  const db = await getDb();

  const userId = String(formData.get("userId") || "").trim();
  if (!userId) {
    return { error: "User ID is required." };
  }

  const target = (
    await db.select().from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!target) {
    return { error: "User not found." };
  }

  const targetGroups = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, userId));
  const targetIsDeveloper = targetGroups.some((g) => g.groupId === "DEVELOPER");
  const targetIsOwner = targetGroups.some((g) => g.groupId === "OWNER");
  const actorIsDeveloper = actor.groups.includes("DEVELOPER");
  const actorIsOwner = actor.groups.includes("OWNER") || actorIsDeveloper;

  if (targetIsDeveloper && !actorIsDeveloper) {
    return { error: "User not found." };
  }
  if (targetIsOwner && !actorIsOwner) {
    return { error: "Only an Admin (Owner) can reset an Owner account password." };
  }

  const temporaryPassword = generateTemporaryPassword(12);
  const passwordHash = await hashPassword(temporaryPassword);

  await db
    .update(users)
    .set({
      passwordHash,
      mustChangePassword: true,
    })
    .where(eq(users.id, userId));

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_PASSWORD_RESET",
    entityType: "USER",
    entityId: userId,
    details: {
      targetEmail: target.email,
      resetBy: actor.name,
      mustChangePassword: true,
    },
  });

  const emailContent = buildTemporaryPasswordEmail({
    name: target.name,
    email: target.email,
    username: target.username,
    staffCode: target.staffCode,
    temporaryPassword,
    reason: "PASSWORD_RESET",
    resetByName: actor.name,
  });
  await sendNotification(db, {
    channel: "EMAIL",
    recipientUserId: target.id,
    recipientContact: target.email,
    eventType: "USER_PASSWORD_RESET",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "USER",
    entityId: target.id,
  });

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");

  return {
    reset: {
      userId: target.id,
      name: target.name,
      email: target.email,
      staffCode: target.staffCode,
      temporaryPassword,
    },
  };
}

export async function updateUserGroupsAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const userId = String(formData.get("userId") || "").trim();
  const actorIsDeveloper = actor.groups.includes("DEVELOPER");
  const allowedGroups: readonly GroupId[] = actorIsDeveloper
    ? ALL_GROUP_IDS
    : PUBLIC_GROUP_IDS;
  const selected = formData
    .getAll("groups")
    .map((g) => String(g) as GroupId)
    .filter((g) => allowedGroups.includes(g));

  if (!userId || selected.length === 0) {
    throw new Error("A user must belong to at least one role group.");
  }

  const existingGroups = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, userId));
  if (
    existingGroups.some((g) => g.groupId === "DEVELOPER") &&
    !actor.groups.includes("DEVELOPER")
  ) {
    throw new Error("User not found.");
  }

  await db.delete(userGroups).where(eq(userGroups.userId, userId));
  for (const g of selected) {
    await db.insert(userGroups).values({ userId, groupId: g });
  }

  // If CLEANER role added and no linked cleaner profile exists, auto-create one
  if (selected.includes("CLEANER")) {
    const linked = await db
      .select({ id: cleaners.id })
      .from(cleaners)
      .where(eq(cleaners.userId, userId))
      .limit(1);
    if (linked.length === 0) {
      const targetUser = (
        await db.select().from(users).where(eq(users.id, userId)).limit(1)
      )[0];
      if (targetUser) {
        const cleanerId = await nextRecordId(db, "CLEANER");
        await db.insert(cleaners).values({
          id: cleanerId,
          userId,
          name: targetUser.name,
          phone: targetUser.phone || "Pending phone",
          email: targetUser.email,
          serviceAreas: "All Areas",
          availability: "Mon-Sat",
          agreedRate: 35,
          rateType: "PERCENTAGE",
          isActive: true,
          notes: "Auto-created when CLEANER role was assigned",
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_GROUPS_UPDATED",
    entityType: "USER",
    entityId: userId,
    details: { groups: selected },
  });

  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/leads");
  revalidatePath("/cleaners");
  revalidatePath("/websites-seo");
  redirect("/admin?tab=staff&saved=roles");
}

export async function updateUserAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const userId = String(formData.get("userId") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const username = String(formData.get("username") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "");
  const staffCode = String(formData.get("staffCode") || "")
    .trim()
    .toUpperCase();
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const phone = String(formData.get("phone") || "").trim().slice(0, 40) || null;
  const commissionRate = Number(formData.get("commissionRate") || 0);
  const shiftRaw = String(formData.get("shift") || "").trim().toUpperCase();
  const isActive = formData.get("isActive") === "on";
  const actorIsDeveloper = actor.groups.includes("DEVELOPER");
  const allowedGroups: readonly GroupId[] = actorIsDeveloper
    ? ALL_GROUP_IDS
    : PUBLIC_GROUP_IDS;
  const selectedGroups = formData
    .getAll("groups")
    .map((g) => String(g) as GroupId)
    .filter((g) => allowedGroups.includes(g));

  if (!userId || !name || !email) {
    throw new Error("User ID, name, and email are required.");
  }
  if (selectedGroups.length === 0) {
    throw new Error("A user must belong to at least one role group.");
  }
  if (userId === actor.id && !isActive) {
    throw new Error("You cannot deactivate your own active Owner account.");
  }

  const existing = (
    await db.select().from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!existing) throw new Error("User not found.");

  const existingGroups = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, userId));
  if (
    existingGroups.some((g) => g.groupId === "DEVELOPER") &&
    !actor.groups.includes("DEVELOPER")
  ) {
    throw new Error("User not found.");
  }

  const updateData: {
    name: string;
    email: string;
    phone: string | null;
    username?: string;
    staffCode?: string;
    shift?: string;
    commissionRate: number;
    isActive: boolean;
  } = {
    name,
    email,
    phone,
    ...(username ? { username } : {}),
    ...(staffCode ? { staffCode } : {}),
    ...(shiftRaw === "AM" || shiftRaw === "PM" || shiftRaw === "ANY"
      ? { shift: shiftRaw }
      : {}),
    commissionRate: Number.isFinite(commissionRate) ? commissionRate : existing.commissionRate,
    isActive,
  };

  await db.update(users).set(updateData).where(eq(users.id, userId));

  // Sync groups
  await db.delete(userGroups).where(eq(userGroups.userId, userId));
  for (const g of selectedGroups) {
    await db.insert(userGroups).values({ userId, groupId: g });
  }

  // Sync linked cleaner profile status & details with user active state / CLEANER role
  const linkedCleaner = await db
    .select({ id: cleaners.id })
    .from(cleaners)
    .where(eq(cleaners.userId, userId))
    .limit(1);

  if (selectedGroups.includes("CLEANER")) {
    if (linkedCleaner.length === 0) {
      const cleanerId = await nextRecordId(db, "CLEANER");
      await db.insert(cleaners).values({
        id: cleanerId,
        userId,
        name,
        phone: phone || "Pending phone",
        email,
        serviceAreas: "All Areas",
        availability: "Mon-Sat",
        agreedRate: 35,
        rateType: "PERCENTAGE",
        isActive,
        notes: "Auto-created when CLEANER role was assigned",
        createdAt: new Date().toISOString(),
      });
    } else {
      await db
        .update(cleaners)
        .set({
          name,
          email,
          ...(phone ? { phone } : {}),
          isActive,
        })
        .where(eq(cleaners.userId, userId));
    }
  } else if (linkedCleaner.length > 0) {
    await db
      .update(cleaners)
      .set({ isActive: false })
      .where(eq(cleaners.userId, userId));
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_UPDATED",
    entityType: "USER",
    entityId: userId,
    details: {
      name,
      email,
      shift: updateData.shift,
      commissionRate: updateData.commissionRate,
      isActive,
      groups: selectedGroups,
    },
  });

  revalidatePath("/admin");
  revalidatePath("/cleaners");
  revalidatePath("/dashboard");
  revalidatePath("/leads");
  revalidatePath("/websites-seo");
  redirect("/admin?tab=staff&saved=user");
}

export async function createServiceTypeAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const category =
    String(formData.get("category") || "").trim() ||
    "End of Lease & Residential";
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim() || null;

  if (!name) {
    throw new Error("Service type name is required.");
  }

  const id = await nextRecordId(db, "SERVICE_TYPE");
  const now = new Date().toISOString();

  await db.insert(serviceTypes).values({
    id,
    category,
    name,
    description,
    isActive: true,
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "SERVICE_TYPE_CREATED",
    entityType: "GROUP",
    entityId: id,
    details: { category, name, description },
  });

  invalidateServiceTypesCache();
  revalidatePath("/admin");
  revalidatePath("/leads");
}

export async function toggleServiceTypeActiveAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const id = String(formData.get("serviceTypeId") || "").trim();
  const existing = (
    await db.select().from(serviceTypes).where(eq(serviceTypes.id, id)).limit(1)
  )[0];
  if (!existing) throw new Error("Service type not found.");

  const nextActive = !existing.isActive;
  await db
    .update(serviceTypes)
    .set({ isActive: nextActive })
    .where(eq(serviceTypes.id, id));

  await logAudit(db, {
    actorId: actor.id,
    action: "SERVICE_TYPE_TOGGLED",
    entityType: "GROUP",
    entityId: id,
    details: { name: existing.name, isActive: nextActive },
  });

  invalidateServiceTypesCache();
  revalidatePath("/admin");
  revalidatePath("/leads");
}

export async function updateCommissionRulesAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const name =
    String(formData.get("name") || "").trim() ||
    "Standard Shared-Shift Commission Split";
  const ownerSharePct = Number(formData.get("ownerSharePct") || 30);
  const converterSharePct = Number(formData.get("converterSharePct") || 50);
  const assistantSharePct = Number(formData.get("assistantSharePct") || 20);
  const requireFinalPayment = formData.get("requireFinalPayment") === "on";
  const isApproved = formData.get("isApproved") === "on";

  const sum = ownerSharePct + converterSharePct + assistantSharePct;
  if (Math.abs(sum - 100) > 0.01) {
    throw new Error(
      `Commission shares must add up to 100% (currently ${sum}%).`
    );
  }

  const now = new Date().toISOString();

  await db
    .insert(commissionRules)
    .values({
      id: "DEFAULT",
      name,
      ownerSharePct,
      converterSharePct,
      assistantSharePct,
      requireFinalPayment,
      isApproved,
      approvedById: isApproved ? actor.id : null,
      approvedAt: isApproved ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: commissionRules.id,
      set: {
        name,
        ownerSharePct,
        converterSharePct,
        assistantSharePct,
        requireFinalPayment,
        isApproved,
        approvedById: isApproved ? actor.id : null,
        approvedAt: isApproved ? now : null,
        updatedAt: now,
      },
    });

  await logAudit(db, {
    actorId: actor.id,
    action: "COMMISSION_RULES_UPDATED",
    entityType: "GROUP",
    entityId: "DEFAULT",
    details: {
      name,
      ownerSharePct,
      converterSharePct,
      assistantSharePct,
      requireFinalPayment,
      isApproved,
    },
  });

  revalidatePath("/admin");
  revalidatePath("/dashboard");
}
