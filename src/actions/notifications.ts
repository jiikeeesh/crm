"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { runReminderSweep } from "@/lib/reminders";

function userNotificationScope(userId: string, email: string) {
  return or(
    eq(notifications.recipientUserId, userId),
    eq(notifications.recipientContact, email)
  );
}

export async function runRemindersNowAction() {
  await requireUser();
  const db = await getDb();
  await runReminderSweep(db);
  revalidatePath("/notifications");
  revalidatePath("/admin");
  revalidatePath("/dashboard");
}

export async function markNotificationReadAction(formData: FormData) {
  const user = await requireUser();
  const db = await getDb();
  const id = String(formData.get("notificationId") || "").trim();
  if (!id) return;

  await db
    .update(notifications)
    .set({ status: "READ" })
    .where(
      and(eq(notifications.id, id), userNotificationScope(user.id, user.email))
    );

  revalidatePath("/notifications");
  revalidatePath("/admin");
}

export async function markAllNotificationsReadAction() {
  const user = await requireUser();
  const db = await getDb();

  await db
    .update(notifications)
    .set({ status: "READ" })
    .where(
      and(
        userNotificationScope(user.id, user.email),
        ne(notifications.status, "READ")
      )
    );

  revalidatePath("/notifications");
  revalidatePath("/admin");
}

export async function deleteNotificationAction(formData: FormData) {
  const user = await requireUser();
  const db = await getDb();
  const id = String(formData.get("notificationId") || "").trim();
  if (!id) return;

  await db
    .delete(notifications)
    .where(
      and(eq(notifications.id, id), userNotificationScope(user.id, user.email))
    );

  revalidatePath("/notifications");
  revalidatePath("/admin");
}

export async function clearAllNotificationsAction() {
  const user = await requireUser();
  const db = await getDb();

  await db
    .delete(notifications)
    .where(userNotificationScope(user.id, user.email));

  revalidatePath("/notifications");
  revalidatePath("/admin");
}
