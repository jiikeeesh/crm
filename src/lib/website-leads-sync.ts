import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  leadActivities,
  leads,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import { buildLeadInquiryThankYouEmail } from "@/lib/titan-smtp";

interface RawWebsiteQuoteLead {
  id: number | string;
  lead_ref?: string | null;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  suburb?: string | null;
  service_area?: string | null;
  service?: string | null;
  service_type?: string | null;
  items?: string | null;
  floor_access?: string | null;
  van_parking?: string | null;
  when_needed?: string | null;
  preferred_date?: string | null;
  additional_info?: string | null;
  notes?: string | null;
  total_incl_gst?: number | string | null;
  total?: number | string | null;
  quoted_amount?: number | string | null;
  source?: string | null;
  created_at?: string | null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches a website quote's service name/items to an active service in `service_types`.
 */
function matchServiceType(
  rawService: string,
  rawItems: string,
  activeServices: { name: string; category: string }[]
): string {
  const cleaned = rawService.trim();
  const normService = normalizeText(cleaned);
  const normItems = normalizeText(rawItems);

  if (normService) {
    // 1. Exact case-insensitive match
    const exact = activeServices.find(
      (st) => normalizeText(st.name) === normService
    );
    if (exact) return exact.name;

    // 2. Substring match (either direction)
    const partial = activeServices.find((st) => {
      const n = normalizeText(st.name);
      return n.includes(normService) || normService.includes(n);
    });
    if (partial) return partial.name;
  }

  // 3. Keyword / word-overlap match across service + items
  const haystack = `${normService} ${normItems}`.trim();
  if (haystack) {
    const keywordMatch = activeServices.find((st) => {
      const n = normalizeText(st.name);
      if (haystack.includes(n)) return true;
      const tokens = n.split(" ").filter((t) => t.length >= 4 && t !== "cleaning");
      return tokens.length > 0 && tokens.every((t) => haystack.includes(t));
    });
    if (keywordMatch) return keywordMatch.name;

    // Fallback category keyword hints
    if (haystack.includes("carpet") || haystack.includes("rug")) {
      const carpet = activeServices.find((st) =>
        normalizeText(st.name).includes("carpet")
      );
      if (carpet) return carpet.name;
    }
    if (haystack.includes("upholstery") || haystack.includes("sofa") || haystack.includes("couch") || haystack.includes("mattress")) {
      const uph = activeServices.find((st) =>
        normalizeText(st.name).includes("upholstery") ||
        normalizeText(st.name).includes("mattress")
      );
      if (uph) return uph.name;
    }
    if (haystack.includes("lease") || haystack.includes("bond") || haystack.includes("vacate")) {
      const eol = activeServices.find((st) =>
        normalizeText(st.name).includes("end of lease")
      );
      if (eol) return eol.name;
    }
    if (haystack.includes("airbnb")) {
      const abnb = activeServices.find((st) =>
        normalizeText(st.name).includes("airbnb") ||
        normalizeText(st.name).includes("air bnb")
      );
      if (abnb) return abnb.name;
    }
  }

  return cleaned || activeServices[0]?.name || "General Cleaning";
}

function extractServiceArea(row: RawWebsiteQuoteLead): string {
  const direct = (row.suburb || row.service_area || "").trim();
  if (direct) return direct;
  const addr = (row.address || "").trim();
  if (!addr) return "Greater Sydney";
  const parts = addr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 2].replace(/\bNSW\b|\b\d{4}\b/gi, "").trim() || parts[1];
  }
  return addr.slice(0, 48);
}

function buildQuoteNotes(row: RawWebsiteQuoteLead): string {
  const pieces: string[] = [];
  if (row.lead_ref) pieces.push(`Website Ref: ${row.lead_ref}`);
  if (row.items) pieces.push(`Items: ${row.items}`);
  if (row.floor_access) pieces.push(`Floor: ${row.floor_access}`);
  if (row.van_parking) pieces.push(`Parking: ${row.van_parking}`);
  if (row.when_needed) pieces.push(`Timing: ${row.when_needed}`);
  if (row.additional_info) pieces.push(`Extra: ${row.additional_info}`);
  if (row.notes && !pieces.length) pieces.push(row.notes);
  return pieces.join(" | ");
}

export async function syncWebsiteLeads(db: Database): Promise<{
  synced: number;
  leadIds: string[];
}> {
  let d1: D1Database | undefined;
  try {
    const { env } = await getCloudflareContext({ async: true });
    d1 = env?.DB;
  } catch {
    return { synced: 0, leadIds: [] };
  }
  if (!d1) return { synced: 0, leadIds: [] };

  // Ensure website_quote_leads table exists before querying
  const tableCheck = await d1
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='website_quote_leads' LIMIT 1`
    )
    .first<{ name?: string }>();
  if (!tableCheck?.name) {
    return { synced: 0, leadIds: [] };
  }

  const { results } = await d1
    .prepare(
      `SELECT * FROM website_quote_leads WHERE crm_synced = 0 ORDER BY id ASC LIMIT 50`
    )
    .all<RawWebsiteQuoteLead>();

  if (!results || results.length === 0) {
    return { synced: 0, leadIds: [] };
  }

  // Load active service types & eligible staff once for the batch
  const [activeServices, allUsers, allUserGroups] = await Promise.all([
    db
      .select({ name: serviceTypes.name, category: serviceTypes.category })
      .from(serviceTypes)
      .where(eq(serviceTypes.isActive, true)),
    db.select().from(users).where(eq(users.isActive, true)),
    db
      .select()
      .from(userGroups)
      .where(inArray(userGroups.groupId, ["SALES_REP", "MANAGER", "OWNER"])),
  ]);

  const groupMap = new Map<string, string[]>();
  for (const ug of allUserGroups) {
    const arr = groupMap.get(ug.userId) || [];
    arr.push(ug.groupId);
    groupMap.set(ug.userId, arr);
  }

  const salesRepUsers = allUsers.filter((u) =>
    (groupMap.get(u.id) || []).includes("SALES_REP")
  );
  const defaultOwner =
    salesRepUsers[0] ||
    allUsers.find((u) => (groupMap.get(u.id) || []).includes("OWNER")) ||
    allUsers.find((u) => (groupMap.get(u.id) || []).includes("MANAGER")) ||
    allUsers[0];

  if (!defaultOwner) {
    return { synced: 0, leadIds: [] };
  }

  const leadIds: string[] = [];

  for (const row of results) {
    // Atomic claim: prevents duplicate imports when /leads, cron, and webhook overlap
    const claim = await d1
      .prepare(
        `UPDATE website_quote_leads SET crm_synced = 1 WHERE id = ? AND crm_synced = 0`
      )
      .bind(row.id)
      .run();
    if (!claim.meta || (claim.meta.changes ?? 0) === 0) {
      continue;
    }

    const now = new Date().toISOString();
    const leadId = await nextRecordId(db, "LEAD");
    const customerName =
      (row.full_name || row.name || "Website Customer").trim() ||
      "Website Customer";
    const phone = (row.phone || "").trim() || "Pending phone";
    const email = (row.email || "").trim() || null;
    const address = (row.address || "").trim() || "Address TBC";
    const serviceArea = extractServiceArea(row);
    const matchedService = matchServiceType(
      row.service || row.service_type || "",
      row.items || "",
      activeServices
    );
    const rawAmount = Number(
      row.total_incl_gst ?? row.total ?? row.quoted_amount ?? 0
    );
    const quotedAmount =
      Number.isFinite(rawAmount) && rawAmount > 0
        ? Number(rawAmount.toFixed(2))
        : 0;
    const leadSource =
      (row.source || "").trim() || "Website Quote Calculator";
    const preferredDate = (row.preferred_date || "").trim() || null;
    const notes = buildQuoteNotes(row) || null;

    await db.insert(leads).values({
      id: leadId,
      customerName,
      phone,
      email,
      address,
      serviceArea,
      serviceType: matchedService,
      leadSource,
      quotedAmount,
      preferredDate,
      status: "NEW",
      nextFollowUpAt: null,
      leadOwnerId: defaultOwner.id,
      convertedById: null,
      assistedById: null,
      depositRequired: 100,
      depositStatus: "UNPAID",
      depositAmount: 0,
      notes,
      createdAt: now,
      updatedAt: now,
    });

    const actId = await nextRecordId(db, "ACTIVITY");
    await db.insert(leadActivities).values({
      id: actId,
      leadId,
      authorId: defaultOwner.id,
      type: "NOTE",
      summary: `Auto-imported website quote (${leadSource})${quotedAmount > 0 ? ` — Est. A$${quotedAmount.toFixed(2)} incl. GST` : ""}. Service matched: ${matchedService}.${notes ? ` Details: ${notes}` : ""}`,
      shiftLabel: "Website Quote",
      createdAt: now,
    });

    await logAudit(db, {
      actorId: defaultOwner.id,
      action: "WEBSITE_LEAD_SYNCED",
      entityType: "LEAD",
      entityId: leadId,
      details: {
        websiteRowId: row.id,
        websiteLeadRef: row.lead_ref || null,
        customerName,
        serviceType: matchedService,
        quotedAmount,
        leadSource,
      },
    });

    // Notify Sales Reps + Managers/Owners in-app
    for (const rep of salesRepUsers) {
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: rep.id,
        eventType: "LEAD_ASSIGNED",
        title: `New Website Lead: ${leadId} (${customerName})`,
        message: `${matchedService} in ${serviceArea}${quotedAmount > 0 ? ` • Est. A$${quotedAmount.toFixed(2)}` : ""} (${leadSource}).`,
        entityType: "LEAD",
        entityId: leadId,
      });
    }
    await notifyManagersAndOwners(db, {
      eventType: "LEAD_ASSIGNED",
      title: `New Website Lead: ${leadId} (${customerName})`,
      message: `${matchedService} in ${serviceArea}${quotedAmount > 0 ? ` • Est. A$${quotedAmount.toFixed(2)}` : ""} imported from ${leadSource}.`,
      entityType: "LEAD",
      entityId: leadId,
    });

    // Automatically send Thank-You email from info@squeakykleaners.com.au to the client
    if (email && email.includes("@")) {
      try {
        const thankYou = buildLeadInquiryThankYouEmail({ customerName });
        await sendNotification(db, {
          channel: "EMAIL",
          recipientContact: email,
          eventType: "LEAD_INQUIRY_ACKNOWLEDGEMENT",
          title: thankYou.subject,
          message: thankYou.text,
          html: thankYou.html,
          entityType: "LEAD",
          entityId: leadId,
          senderProfile: "INFO",
        });
      } catch {
        // Non-fatal: lead is already saved in CRM
      }
    }

    leadIds.push(leadId);
  }

  return { synced: leadIds.length, leadIds };
}
