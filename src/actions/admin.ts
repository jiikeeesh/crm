"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { cleaners, userGroups, users } from "@/db/schema";
import { hashPassword, requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import type { GroupId } from "@/lib/rbac";

const VALID_GROUPS: GroupId[] = ["OWNER", "MANAGER", "SALES_REP", "CLEANER"];

export async function createUserAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") || "").trim();
  const commissionRate = Number(formData.get("commissionRate") || 0.1);
  const groupId = String(formData.get("groupId") || "SALES_REP").trim() as GroupId;

  if (!name || !email || password.length < 6) {
    throw new Error("Name, email, and a password (min 6 chars) are required.");
  }
  if (!VALID_GROUPS.includes(groupId)) {
    throw new Error("Invalid role group.");
  }

  const userId = await nextRecordId(db, "USER");
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await db.insert(users).values({
    id: userId,
    name,
    email,
    passwordHash,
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
      notes: "Auto-created with CLEANER login account",
      createdAt: now,
    });
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_CREATED",
    entityType: "USER",
    entityId: userId,
    details: { email, name, groupId, commissionRate },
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
