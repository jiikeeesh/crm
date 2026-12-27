import { NextResponse } from "next/server";
import { and, desc, eq, gt, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { leads, notifications } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import {
  maybeSyncPendingPayments,
  maybeSyncWebsiteLeads,
  maybeTriggerLeadFollowUps,
} from "@/lib/reminders";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const since = url.searchParams.get("since");
  const db = await getDb();

  // Auto-sync any new website quote leads (every 8s), pending Square payments (every 8s), and 2-day follow-ups (every 30m)
  const [syncedLeadsCount, syncedPaymentsCount] = await Promise.all([
    maybeSyncWebsiteLeads(db),
    maybeSyncPendingPayments(db),
    maybeTriggerLeadFollowUps(db),
  ]);

  const conditions = [
    eq(notifications.channel, "IN_APP"),
    eq(notifications.recipientUserId, user.id),
    ne(notifications.status, "READ"),
  ];
  if (since) {
    conditions.push(gt(notifications.createdAt, since));
  }

  const [rows, unreadCountRows, latestLeadRows] = await Promise.all([
    db
      .select({
        id: notifications.id,
        eventType: notifications.eventType,
        title: notifications.title,
        message: notifications.message,
        entityType: notifications.entityType,
        entityId: notifications.entityId,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt))
      .limit(15),
    db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(
        and(
          eq(notifications.channel, "IN_APP"),
          eq(notifications.recipientUserId, user.id),
          ne(notifications.status, "READ")
        )
      ),
    db
      .select({ id: leads.id, createdAt: leads.createdAt })
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(1),
  ]);

  return NextResponse.json({
    serverTime: new Date().toISOString(),
    unreadCount: Number(unreadCountRows[0]?.count ?? 0),
    syncedLeadsCount,
    syncedPaymentsCount,
    latestLeadId: latestLeadRows[0]?.id ?? null,
    notifications: rows,
  });
}
