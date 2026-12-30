import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { leads, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  checkTechomCallingHealth,
  getTechomCallInsights,
  listTechomCalls,
  listTechomContacts,
  listTechomExtensions,
  techomRequest,
  type MatchedCallLead,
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

  if (action === "extensions") {
    const result = await listTechomExtensions();
    return NextResponse.json(result);
  }

  if (action === "contacts") {
    const result = await listTechomContacts();
    return NextResponse.json(result);
  }

  const page = Number(url.searchParams.get("page") || "1") || 1;
  const phoneFilter = (url.searchParams.get("phone") || "").trim();
  const perPage = phoneFilter
    ? 50
    : Number(url.searchParams.get("per_page") || "15") || 15;
  const result = await listTechomCalls(page, perPage);

  let finalCalls = result.calls;

  const getCustomerSideDigits = (c: {
    direction: string;
    from: string;
    to: string;
  }): string[] => {
    const dir = (c.direction || "").toUpperCase();
    const fromDigits = c.from.replace(/\D/g, "").slice(-9);
    const toDigits = c.to.replace(/\D/g, "").slice(-9);
    if (dir === "OUTBOUND") return toDigits.length >= 8 ? [toDigits] : [];
    if (dir === "INBOUND") return fromDigits.length >= 8 ? [fromDigits] : [];
    return [fromDigits, toDigits].filter((d) => d.length >= 8);
  };

  if (phoneFilter && result.ok) {
    const targetDigits = phoneFilter.replace(/\D/g, "").slice(-9);
    if (targetDigits.length >= 8) {
      finalCalls = finalCalls.filter((c) =>
        getCustomerSideDigits(c).includes(targetDigits)
      );
    }
  }

  // RBAC-gated Lead Matching: only attach full Lead details if user has `calls:lead_match` + `leads:read`
  const canSeeMatchedLeads =
    hasPermission(user, "calls:lead_match") &&
    hasPermission(user, "leads:read");

  if (result.ok && finalCalls.length > 0 && canSeeMatchedLeads) {
    try {
      const db = await getDb();
      const [recentLeads, allUsers] = await Promise.all([
        db.select().from(leads).orderBy(desc(leads.updatedAt)).limit(500),
        db.select({ id: users.id, name: users.name }).from(users),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u.name]));
      const leadByDigits = new Map<string, MatchedCallLead>();
      for (const l of recentLeads) {
        const d = (l.phone || "").replace(/\D/g, "").slice(-9);
        if (d.length >= 8 && !leadByDigits.has(d)) {
          leadByDigits.set(d, {
            id: l.id,
            customerName: l.customerName,
            email: l.email,
            phone: l.phone,
            serviceType: l.serviceType,
            address: l.address,
            serviceArea: l.serviceArea,
            quotedAmount: l.quotedAmount,
            status: l.status,
            depositStatus: l.depositStatus,
            preferredDate: l.preferredDate,
            ownerName: userMap.get(l.leadOwnerId) || l.leadOwnerId,
          });
        }
      }

      finalCalls = finalCalls.map((c) => {
        const customerDigitsList = getCustomerSideDigits(c);
        let matched: MatchedCallLead | null = null;
        for (const d of customerDigitsList) {
          const hit = leadByDigits.get(d);
          if (hit) {
            matched = hit;
            break;
          }
        }
        return { ...c, matchedLead: matched };
      });
    } catch {
      // Non-fatal: still return call list if lead lookup fails
    }
  }

  return NextResponse.json({ ...result, calls: finalCalls });
}

/**
 * Proxies Techom Directory Contact & Extension/Softphone mutations
 * (`/contacts/create|update|delete`, `/extensions/create|update|delete`,
 * `/extensions/softphone-add|softphone-remove|softphone-reset-pass`).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasPermission(user, "ringotel:access")) {
    return NextResponse.json(
      { error: "Forbidden: requires Ringotel/Techom access permission." },
      { status: 403 }
    );
  }

  let body: { action?: string; payload?: Record<string, unknown> } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = String(body.action || "").trim();
  const payload = body.payload || {};

  const ROUTE_MAP: Record<
    string,
    { method: "POST" | "PUT" | "DELETE"; path: string; adminOnly?: boolean }
  > = {
    create_contact: { method: "POST", path: "/contacts/create" },
    update_contact: { method: "PUT", path: "/contacts/update" },
    delete_contact: { method: "DELETE", path: "/contacts/delete" },
    create_extension: { method: "POST", path: "/extensions/create", adminOnly: true },
    update_extension: { method: "PUT", path: "/extensions/update", adminOnly: true },
    delete_extension: { method: "DELETE", path: "/extensions/delete", adminOnly: true },
    softphone_add: { method: "POST", path: "/extensions/softphone-add", adminOnly: true },
    softphone_remove: { method: "DELETE", path: "/extensions/softphone-remove", adminOnly: true },
    softphone_reset_pass: {
      method: "POST",
      path: "/extensions/softphone-reset-pass",
      adminOnly: true,
    },
  };

  const spec = ROUTE_MAP[action];
  if (!spec) {
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  }
  if (spec.adminOnly && !hasPermission(user, "admin:manage")) {
    return NextResponse.json(
      { error: "Forbidden: extension & softphone changes require Admin/Developer." },
      { status: 403 }
    );
  }

  const res = await techomRequest(spec.method, spec.path, { body: payload });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: res.error || "Techom API request failed." },
      { status: res.status >= 400 ? res.status : 502 }
    );
  }
  return NextResponse.json({ ok: true, data: res.data });
}
