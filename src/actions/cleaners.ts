"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { cleaners, jobDispatchRequests, jobs } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export async function createCleanerAction(formData: FormData) {
  const actor = await requirePermission("cleaners:manage");
  const db = await getDb();

  const name = String(formData.get("name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const serviceAreas = String(formData.get("serviceAreas") || "").trim();
  const availability = String(formData.get("availability") || "").trim();
  const abnStatus = String(formData.get("abnStatus") || "NOT_REGISTERED")
    .trim()
    .toUpperCase();
  const abnNumber = String(formData.get("abnNumber") || "").trim() || null;
  const cleaningExperience =
    String(formData.get("cleaningExperience") || "").trim() || null;
  const agreedRateRaw = formData.get("agreedRate");
  const agreedRate =
    agreedRateRaw !== null && String(agreedRateRaw).trim() !== ""
      ? Number(agreedRateRaw)
      : 35;
  const rateType = String(formData.get("rateType") || "PERCENTAGE").trim();
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!name || !phone || !serviceAreas || !availability) {
    throw new Error("Name, phone, service areas, and availability are required.");
  }

  const cleanerId = await nextRecordId(db, "CLEANER");
  const now = new Date().toISOString();

  await db.insert(cleaners).values({
    id: cleanerId,
    name,
    phone,
    email,
    serviceAreas,
    availability,
    abnStatus: ["REGISTERED", "PENDING", "NOT_REGISTERED"].includes(abnStatus)
      ? abnStatus
      : "NOT_REGISTERED",
    abnNumber,
    cleaningExperience,
    agreedRate: Number.isFinite(agreedRate) ? agreedRate : 0,
    rateType,
    isActive: true,
    notes,
    createdAt: now,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_CREATED",
    entityType: "CLEANER",
    entityId: cleanerId,
    details: { name, serviceAreas, agreedRate, rateType },
  });

  revalidatePath("/cleaners");
  revalidatePath("/jobs");
}

/**
 * Updates a cleaner's operational profile details:
 * - Availability (days & working hours/shifts)
 * - ABN registration status & ABN number
 * - Contact details (phone, email, service areas)
 * - Cleaning experience (commercial, strata, end-of-lease, etc.)
 * - Other relevant information / notes
 *
 * Accessible to roles with `cleaners:edit_profile` (Developer, Admin/Owner, and Sales Rep).
 */
export async function updateCleanerProfileAction(formData: FormData) {
  const actor = await requirePermission("cleaners:edit_profile");
  const db = await getDb();

  const cleanerId = String(formData.get("cleanerId") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const email = String(formData.get("email") || "").trim() || null;
  const serviceAreas = String(formData.get("serviceAreas") || "").trim();
  const availability = String(formData.get("availability") || "").trim();
  const abnStatusRaw = String(formData.get("abnStatus") || "NOT_REGISTERED")
    .trim()
    .toUpperCase();
  const abnStatus = ["REGISTERED", "PENDING", "NOT_REGISTERED"].includes(
    abnStatusRaw
  )
    ? abnStatusRaw
    : "NOT_REGISTERED";
  const abnNumber = String(formData.get("abnNumber") || "").trim() || null;
  const cleaningExperience =
    String(formData.get("cleaningExperience") || "").trim() || null;
  const notes = String(formData.get("notes") || "").trim() || null;

  if (!cleanerId) throw new Error("Cleaner ID is required.");
  if (!phone || !availability) {
    throw new Error("Contact phone and availability are required.");
  }

  const existing = (
    await db
      .select()
      .from(cleaners)
      .where(eq(cleaners.id, cleanerId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Cleaner not found.");

  await db
    .update(cleaners)
    .set({
      phone,
      email,
      ...(serviceAreas ? { serviceAreas } : {}),
      availability,
      abnStatus,
      abnNumber,
      cleaningExperience,
      notes,
    })
    .where(eq(cleaners.id, cleanerId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_PROFILE_UPDATED",
    entityType: "CLEANER",
    entityId: cleanerId,
    details: {
      name: existing.name,
      phone,
      email,
      availability,
      abnStatus,
      abnNumber,
      cleaningExperience,
    },
  });

  revalidatePath("/cleaners");
  revalidatePath("/jobs");
}

export async function toggleCleanerActiveAction(formData: FormData) {
  const actor = await requirePermission("cleaners:manage");
  const db = await getDb();

  const cleanerId = String(formData.get("cleanerId") || "").trim();
  const existing = (
    await db.select().from(cleaners).where(eq(cleaners.id, cleanerId)).limit(1)
  )[0];
  if (!existing) throw new Error("Cleaner not found.");

  const nextActive = !existing.isActive;
  await db
    .update(cleaners)
    .set({ isActive: nextActive })
    .where(eq(cleaners.id, cleanerId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_STATUS_CHANGED",
    entityType: "CLEANER",
    entityId: cleanerId,
    details: { isActive: nextActive },
  });

  revalidatePath("/cleaners");
  revalidatePath("/jobs");
}

export async function deleteCleanerAction(formData: FormData) {
  const actor = await requirePermission("records:delete");
  const db = await getDb();

  const cleanerId = String(formData.get("cleanerId") || "").trim();
  if (!cleanerId) throw new Error("Cleaner ID is required.");

  const existing = (
    await db
      .select()
      .from(cleaners)
      .where(eq(cleaners.id, cleanerId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Cleaner not found.");

  // Safely detach FK references on jobs and dispatch requests before deleting
  await db
    .update(jobs)
    .set({ cleanerId: null })
    .where(eq(jobs.cleanerId, cleanerId));
  await db
    .update(jobs)
    .set({ offeredCleanerId: null })
    .where(eq(jobs.offeredCleanerId, cleanerId));
  await db
    .update(jobDispatchRequests)
    .set({ preferredCleanerId: null })
    .where(eq(jobDispatchRequests.preferredCleanerId, cleanerId));

  await db.delete(cleaners).where(eq(cleaners.id, cleanerId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_DELETED",
    entityType: "CLEANER",
    entityId: cleanerId,
    details: { name: existing.name, phone: existing.phone },
  });

  revalidatePath("/cleaners");
  revalidatePath("/jobs");
  revalidatePath("/cleaner");
  revalidatePath("/dashboard");
}

export async function updateCleanerRateAction(formData: FormData) {
  const actor = await requirePermission("cleaners:edit_rate");

  const db = await getDb();
  const cleanerId = String(formData.get("cleanerId") || "").trim();
  const agreedRate = Number(formData.get("agreedRate") ?? 0);
  const rateType = String(formData.get("rateType") || "FLAT")
    .trim()
    .toUpperCase();

  if (!cleanerId) {
    throw new Error("Cleaner ID is required.");
  }
  if (!["FLAT", "HOURLY", "PERCENTAGE"].includes(rateType)) {
    throw new Error("Rate type must be FLAT, HOURLY, or PERCENTAGE.");
  }
  if (!Number.isFinite(agreedRate) || agreedRate < 0) {
    throw new Error("Agreed rate must be a valid non-negative number.");
  }
  if (rateType === "PERCENTAGE" && agreedRate > 100) {
    throw new Error("Percentage split cannot exceed 100%.");
  }

  const existing = (
    await db
      .select()
      .from(cleaners)
      .where(eq(cleaners.id, cleanerId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Cleaner not found.");

  await db
    .update(cleaners)
    .set({
      agreedRate: Number(agreedRate.toFixed(2)),
      rateType,
    })
    .where(eq(cleaners.id, cleanerId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CLEANER_RATE_UPDATED",
    entityType: "CLEANER",
    entityId: cleanerId,
    details: {
      name: existing.name,
      previousRate: existing.agreedRate,
      previousRateType: existing.rateType,
      agreedRate: Number(agreedRate.toFixed(2)),
      rateType,
    },
  });

  revalidatePath("/cleaners");
  revalidatePath("/jobs");
  revalidatePath("/cleaner");
}
