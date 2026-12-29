import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { runReminderSweep } from "@/lib/reminders";
import { runSubscriptionReminderSweep } from "@/lib/subscription-reminders";

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured." },
      { status: 503 }
    );
  }
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    const url = new URL(request.url);
    const querySecret = url.searchParams.get("secret");
    const valid =
      authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret;
    if (!valid) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const db = await getDb();
  await ensureSeeded(db);
  const [result, subscriptionsResult] = await Promise.all([
    runReminderSweep(db),
    runSubscriptionReminderSweep(db),
  ]);
  return NextResponse.json({
    ok: true,
    ...result,
    subscriptions: subscriptionsResult,
  });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
