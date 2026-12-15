"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { runReminderSweep } from "@/lib/reminders";

export async function runRemindersNowAction() {
  await requireUser();
  const db = await getDb();
  await runReminderSweep(db);
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function markNotificationReadAction(formData: FormData) {
  await requireUser();
  const db = await getDb();
  const id = String(formData.get("notificationId") || "").trim();
  if (!id) return;

  await db
    .update(notifications)
    .set({ status: "READ" })
    .where(eq(notifications.id, id));

  revalidatePath("/notifications");
}
