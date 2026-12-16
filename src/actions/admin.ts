"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId, type SequenceKey } from "@/db/ids";
import {
  cleaners,
  commissionRules,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { hashPassword, requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import type { GroupId } from "@/lib/rbac";

const VALID_GROUPS: GroupId[] = ["OWNER", "MANAGER", "SALES_REP", "CLEANER"];

const ROLE_CODE_SEQUENCE: Record<GroupId, SequenceKey> = {
  OWNER: "CODE_OWNER",
  MANAGER: "CODE_MANAGER",
  SALES_REP: "CODE_SALES",
  CLEANER: "CODE_CLEANER",
};

export async function createUserAction(formData: FormData) {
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
  const password = String(formData.get("password") || "").trim();
  const commissionRate = Number(formData.get("commissionRate") || 0.1);
  const groupId = String(formData.get("groupId") || "SALES_REP").trim() as GroupId;
  const shiftRaw = String(formData.get("shift") || "ANY").trim().toUpperCase();
  const shift = shiftRaw === "AM" || shiftRaw === "PM" ? shiftRaw : "ANY";

  if (!name || !email || password.length < 6) {
    throw new Error("Name, email, and a password (min 6 chars) are required.");
  }
  if (!VALID_GROUPS.includes(groupId)) {
    throw new Error("Invalid role group.");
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
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await db.insert(users).values({
    id: userId,
    staffCode,
    username,
    name,
    email,
    passwordHash,
    shift,
    commissionRate: Number.isFinite(commissionRate) ? commissionRate : 0.1,
    isActive: true,
    createdAt: now,
  });

  await db.insert(userGroups).values({ userId, groupId });

  if (groupId === "CLEANER") {
    const cleanerId = await nextRecordId(db, "CLEANER");
    await db.insert(cleaners).values({
      id: cleanerId,
      userId,
      name,
      phone: "Pending phone",
      email,
      serviceAreas: "All Areas",
      availability: "Mon-Sat",
      agreedRate: 120,
      rateType: "FLAT",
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
    details: { staffCode, username, email, name, groupId, commissionRate },
  });

  revalidatePath("/admin");
}

export async function updateUserGroupsAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const userId = String(formData.get("userId") || "").trim();
  const selected = formData
    .getAll("groups")
    .map((g) => String(g) as GroupId)
    .filter((g) => VALID_GROUPS.includes(g));

  if (!userId || selected.length === 0) {
    throw new Error("A user must belong to at least one role group.");
  }

  await db.delete(userGroups).where(eq(userGroups.userId, userId));
  for (const g of selected) {
    await db.insert(userGroups).values({ userId, groupId: g });
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_GROUPS_UPDATED",
    entityType: "USER",
    entityId: userId,
    details: { groups: selected },
  });

  revalidatePath("/admin");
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
  const commissionRate = Number(formData.get("commissionRate") || 0);
  const shiftRaw = String(formData.get("shift") || "").trim().toUpperCase();
  const newPassword = String(formData.get("newPassword") || "").trim();
  const isActive = formData.get("isActive") === "on";
  const selectedGroups = formData
    .getAll("groups")
    .map((g) => String(g) as GroupId)
    .filter((g) => VALID_GROUPS.includes(g));

  if (!userId || !name || !email) {
    throw new Error("User ID, name, and email are required.");
  }
  if (selectedGroups.length === 0) {
    throw new Error("A user must belong to at least one role group.");
  }
  if (newPassword && newPassword.length < 6) {
    throw new Error("New password must be at least 6 characters.");
  }
  if (userId === actor.id && !isActive) {
    throw new Error("You cannot deactivate your own active Owner account.");
  }

  const existing = (
    await db.select().from(users).where(eq(users.id, userId)).limit(1)
  )[0];
  if (!existing) throw new Error("User not found.");

  const updateData: {
    name: string;
    email: string;
    username?: string;
    staffCode?: string;
    shift?: string;
    commissionRate: number;
    isActive: boolean;
    passwordHash?: string;
  } = {
    name,
    email,
    ...(username ? { username } : {}),
    ...(staffCode ? { staffCode } : {}),
    ...(shiftRaw === "AM" || shiftRaw === "PM" || shiftRaw === "ANY"
      ? { shift: shiftRaw }
      : {}),
    commissionRate: Number.isFinite(commissionRate) ? commissionRate : existing.commissionRate,
    isActive,
  };

  if (newPassword) {
    updateData.passwordHash = await hashPassword(newPassword);
  }

  await db.update(users).set(updateData).where(eq(users.id, userId));

  // Sync groups
  await db.delete(userGroups).where(eq(userGroups.userId, userId));
  for (const g of selectedGroups) {
    await db.insert(userGroups).values({ userId, groupId: g });
  }

  // If CLEANER role added and no linked cleaner profile exists, auto-create one
  if (selectedGroups.includes("CLEANER")) {
    const linked = await db
      .select({ id: cleaners.id })
      .from(cleaners)
      .where(eq(cleaners.userId, userId))
      .limit(1);
    if (linked.length === 0) {
      const cleanerId = await nextRecordId(db, "CLEANER");
      await db.insert(cleaners).values({
        id: cleanerId,
        userId,
        name,
        phone: "Pending phone",
        email,
        serviceAreas: "All Areas",
        availability: "Mon-Sat",
        agreedRate: 120,
        rateType: "FLAT",
        isActive: true,
        notes: "Auto-created when CLEANER role was assigned",
        createdAt: new Date().toISOString(),
      });
    }
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_UPDATED",
    entityType: "USER",
    entityId: userId,
    details: {
      name,
      email,
      commissionRate: updateData.commissionRate,
      isActive,
      passwordReset: Boolean(newPassword),
      groups: selectedGroups,
    },
  });

  revalidatePath("/admin");
  revalidatePath("/cleaners");
  revalidatePath("/dashboard");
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
