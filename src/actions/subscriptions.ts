"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscriptions } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { runSubscriptionReminderSweep } from "@/lib/subscription-reminders";

function makeSubscriptionId(): string {
  const d = new Date();
  const yy = String(d.getUTCFullYear()).slice(-2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  return `SUB-${yy}${mm}-${rand}`;
}

function makeNoticeToken(): string {
  return `sub_${crypto.randomUUID().replace(/-/g, "")}`;
}

export async function createSubscriptionAction(formData: FormData) {
  const actor = await requirePermission("subscriptions:manage");
  const db = await getDb();

  const name = String(formData.get("name") || "").trim();
  const provider = String(formData.get("provider") || "").trim() || null;
  const category = String(formData.get("category") || "SOFTWARE").trim().toUpperCase();
  const billingCycle = String(formData.get("billingCycle") || "MONTHLY")
    .trim()
    .toUpperCase();
  const costAmount = Number(formData.get("costAmount") || 0);
  const startDate = String(formData.get("startDate") || "").trim() || null;
  let endDate = String(formData.get("endDate") || "").trim();
  const durationPeriod = String(formData.get("durationPeriod") || "").trim().toUpperCase();
  const autoRenew = formData.get("autoRenew") === "on";
  const accountEmail = String(formData.get("accountEmail") || "").trim() || null;
  const accountPassword = String(formData.get("accountPassword") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!endDate && startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const monthsByPeriod: Record<string, number> = {
      "1M": 1,
      "3M": 3,
      "6M": 6,
      "1Y": 12,
      "2Y": 24,
    };
    const addMonths = monthsByPeriod[durationPeriod];
    if (addMonths) {
      const [y, m, d] = startDate.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1 + addMonths, d));
      const expectedMonth = (m - 1 + addMonths) % 12;
      if (dt.getUTCMonth() !== (expectedMonth + 12) % 12) dt.setUTCDate(0);
      endDate = dt.toISOString().slice(0, 10);
    }
  }

  if (!name || !endDate) {
    throw new Error("Subscription name and end date are required.");
  }

  const id = makeSubscriptionId();
  const now = new Date().toISOString();

  await db.insert(subscriptions).values({
    id,
    name,
    provider,
    category,
    billingCycle,
    costAmount: Number.isFinite(costAmount) && costAmount >= 0 ? costAmount : 0,
    startDate,
    endDate,
    autoRenew,
    status: "ACTIVE",
    accountEmail,
    accountPassword,
    notes,
    noticeToken: makeNoticeToken(),
    createdById: actor.id,
    createdAt: now,
    updatedAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "SUBSCRIPTION_CREATED",
    entityType: "SUBSCRIPTION",
    entityId: id,
    details: { name, provider, endDate, costAmount, billingCycle },
  });

  // Immediately evaluate if the new subscription is already within 30 days of end date
  try {
    await runSubscriptionReminderSweep(db);
  } catch {
    // Non-fatal
  }

  revalidatePath("/records");
  revalidatePath("/calendar");
  revalidatePath("/analytics");
}

export async function updateSubscriptionAction(formData: FormData) {
  const actor = await requirePermission("subscriptions:manage");
  const db = await getDb();

  const id = String(formData.get("id") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const provider = String(formData.get("provider") || "").trim() || null;
  const category = String(formData.get("category") || "SOFTWARE").trim().toUpperCase();
  const billingCycle = String(formData.get("billingCycle") || "MONTHLY")
    .trim()
    .toUpperCase();
  const costAmount = Number(formData.get("costAmount") || 0);
  const startDate = String(formData.get("startDate") || "").trim() || null;
  const endDate = String(formData.get("endDate") || "").trim();
  const status = String(formData.get("status") || "ACTIVE").trim().toUpperCase();
  const autoRenew = formData.get("autoRenew") === "on";
  const accountEmail = String(formData.get("accountEmail") || "").trim() || null;
  const accountPassword = String(formData.get("accountPassword") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!id || !name || !endDate) {
    throw new Error("Subscription ID, name, and end date are required.");
  }

  const existing = (
    await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1)
  )[0];
  if (!existing) throw new Error("Subscription record not found.");

  const endDateChanged = existing.endDate !== endDate;
  const now = new Date().toISOString();

  await db
    .update(subscriptions)
    .set({
      name,
      provider,
      category,
      billingCycle,
      costAmount: Number.isFinite(costAmount) && costAmount >= 0 ? costAmount : 0,
      startDate,
      endDate,
      status,
      autoRenew,
      accountEmail,
      accountPassword,
      notes,
      // If renewed / end date changed, reset reminder & escalation cycle for the new period
      ...(endDateChanged
        ? {
            noticeToken: makeNoticeToken(),
            adminRemindedAt: null,
            adminNoticedAt: null,
            adminNoticedBy: null,
            developerEscalatedAt: null,
          }
        : {}),
      updatedAt: now,
    })
    .where(eq(subscriptions.id, id));

  await logAudit(db, {
    actorId: actor.id,
    action: "SUBSCRIPTION_UPDATED",
    entityType: "SUBSCRIPTION",
    entityId: id,
    details: { name, endDate, status, endDateChanged },
  });

  revalidatePath("/records");
  revalidatePath("/calendar");
  revalidatePath("/analytics");
}

export async function markSubscriptionNoticedAction(formData: FormData) {
  const actor = await requirePermission("subscriptions:manage");
  const db = await getDb();

  const id = String(formData.get("id") || "").trim();
  if (!id) throw new Error("Subscription ID is required.");

  const existing = (
    await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1)
  )[0];
  if (!existing) throw new Error("Subscription record not found.");

  const now = new Date().toISOString();
  await db
    .update(subscriptions)
    .set({
      adminNoticedAt: now,
      adminNoticedBy: actor.name,
      updatedAt: now,
    })
    .where(eq(subscriptions.id, id));

  await logAudit(db, {
    actorId: actor.id,
    action: "SUBSCRIPTION_NOTICED",
    entityType: "SUBSCRIPTION",
    entityId: id,
    details: { name: existing.name, endDate: existing.endDate },
  });

  revalidatePath("/records");
}

export async function triggerSubscriptionAlertsAction() {
  await requirePermission("subscriptions:manage");
  const db = await getDb();
  await runSubscriptionReminderSweep(db);
  revalidatePath("/records");
}

export async function deleteSubscriptionAction(formData: FormData) {
  const actor = await requirePermission("subscriptions:manage");
  const db = await getDb();

  const id = String(formData.get("id") || "").trim();
  if (!id) throw new Error("Subscription ID is required.");

  const existing = (
    await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1)
  )[0];
  if (!existing) throw new Error("Subscription record not found.");

  await db.delete(subscriptions).where(eq(subscriptions.id, id));

  await logAudit(db, {
    actorId: actor.id,
    action: "SUBSCRIPTION_DELETED",
    entityType: "SUBSCRIPTION",
    entityId: id,
    details: { name: existing.name, endDate: existing.endDate },
  });

  revalidatePath("/records");
  revalidatePath("/calendar");
  revalidatePath("/analytics");
}
