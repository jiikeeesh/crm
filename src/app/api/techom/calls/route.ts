import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  checkTechomCallingHealth,
  getTechomCallInsights,
  listTechomCalls,
} from "@/lib/techom-calling";

/**
 * Authenticated CRM proxy for Techom Systems Cloud Phone API.
 * Strictly available to roles with `ringotel:access` or `ringotel:call_alerts`
 * (Developer, Owner, Sales Rep).
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !hasPermission(user, "ringotel:access") &&
    !hasPermission(user, "ringotel:call_alerts")
  ) {
    return NextResponse.json(
      { error: "Forbidden: requires Techom/Ringotel access permission." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const action = (url.searchParams.get("action") || "calls").toLowerCase();

  if (action === "ping") {
    const health = await checkTechomCallingHealth();
    return NextResponse.json(health);
  }

  if (action === "detail") {
    const uuid = (url.searchParams.get("uuid") || "").trim();
    if (!uuid) {
      return NextResponse.json(
        { error: "Call uuid is required." },
        { status: 400 }
      );
    }
    const insights = await getTechomCallInsights(uuid);
    return NextResponse.json(insights);
  }

  const page = Number(url.searchParams.get("page") || "1") || 1;
  const perPage = Number(url.searchParams.get("per_page") || "15") || 15;
  const result = await listTechomCalls(page, perPage);
  return NextResponse.json(result);
}
