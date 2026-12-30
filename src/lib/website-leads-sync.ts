import { getCloudflareContext } from "@opennextjs/cloudflare";
import { desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/db";
import { nextRecordId } from "@/db/ids";
import {
  auditLogs,
  leadActivities,
  leads,
  serviceTypes,
  userGroups,
  users,
} from "@/db/schema";
import { logAudit } from "@/lib/audit";
import {
  notifyManagersAndOwners,
  sendNotification,
  sendStaffTaskAssignedEmail,
} from "@/lib/notifications";
import { buildLeadInquiryThankYouEmail } from "@/lib/titan-smtp";
import { maybeAutoSendLeadQuote } from "@/lib/auto-quote";
import { sendLeadThankYouSms } from "@/lib/sms-automation";
import { parseCalendarDateIso } from "@/lib/format";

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
  service_date?: string | null;
  booking_date?: string | null;
  date?: string | null;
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
  const haystack = `${normService} ${normItems}`.trim();

  // Explicit exact-form matching for the 3 End of Lease & Residential services
  // so each keeps its own name in emails/quotes while staying under "End of Lease & Residential"
  if (/\bair\s*bnb|\bairbnb|\bairbub/.test(normService)) {
    const abnb = activeServices.find(
      (st) =>
        normalizeText(st.name).includes("airbnb") ||
        normalizeText(st.name).includes("air bnb")
    );
    return abnb ? abnb.name : "Airbnb Cleaning";
  }
  if (/\bhouse\s*clean/.test(normService)) {
    const house = activeServices.find((st) =>
      normalizeText(st.name).includes("house clean")
    );
    return house ? house.name : "House Cleaning";
  }
  if (/\bend\s*of\s*lease|\bbond\s*clean|\bvacate/.test(normService)) {
    const eol = activeServices.find((st) =>
      normalizeText(st.name).includes("end of lease")
    );
    return eol ? eol.name : "End of Lease Cleaning";
  }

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
    if (haystack.includes("airbnb") || haystack.includes("air bnb")) {
      const abnb = activeServices.find(
        (st) =>
          normalizeText(st.name).includes("airbnb") ||
          normalizeText(st.name).includes("air bnb")
      );
      if (abnb) return abnb.name;
    }
    if (haystack.includes("house clean")) {
      const house = activeServices.find((st) =>
        normalizeText(st.name).includes("house clean")
      );
      if (house) return house.name;
    }
    if (
      haystack.includes("lease") ||
      haystack.includes("bond") ||
      haystack.includes("vacate")
    ) {
      const eol = activeServices.find((st) =>
        normalizeText(st.name).includes("end of lease")
      );
      if (eol) return eol.name;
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
  if (row.items) {
    // Front-end website joins base service & add-ons with " | "; convert to " ; " so add-ons stay inside Items
    const cleanItems = row.items
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)
      .join(" ; ");
    if (cleanItems) pieces.push(`Items: ${cleanItems}`);
  }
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

  const SHIFT_RANK: Record<string, number> = { AM: 0, PM: 1, ANY: 2 };
  const sortByShiftAndId = (
    a: typeof allUsers[number],
    b: typeof allUsers[number]
  ) => {
    const ra = SHIFT_RANK[a.shift || "ANY"] ?? 2;
    const rb = SHIFT_RANK[b.shift || "ANY"] ?? 2;
    if (ra !== rb) return ra - rb;
    return a.id.localeCompare(b.id);
  };

  const salesRepUsers = allUsers
    .filter((u) => (groupMap.get(u.id) || []).includes("SALES_REP"))
    .sort(sortByShiftAndId);

  const adminFallbackUsers = allUsers
    .filter((u) => {
      const roles = groupMap.get(u.id) || [];
      return roles.includes("MANAGER") || roles.includes("OWNER");
    })
    .sort(sortByShiftAndId);

  // Alternate round-robin across all active Sales Reps (AM, PM, ANY); fall back to Manager/Owner
  const assignmentPool =
    salesRepUsers.length > 0
      ? salesRepUsers
      : adminFallbackUsers.length > 0
        ? adminFallbackUsers
        : allUsers;

  if (assignmentPool.length === 0) {
    return { synced: 0, leadIds: [] };
  }

  // Find who received the last synced website lead so we alternate to the next person
  const lastSyncedAudit = (
    await db
      .select({ actorId: auditLogs.actorId })
      .from(auditLogs)
      .where(eq(auditLogs.action, "WEBSITE_LEAD_SYNCED"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1)
  )[0];

  let rotationIdx = 0;
  if (lastSyncedAudit?.actorId) {
    const lastPoolIdx = assignmentPool.findIndex(
      (u) => u.id === lastSyncedAudit.actorId
    );
    if (lastPoolIdx >= 0) {
      rotationIdx = (lastPoolIdx + 1) % assignmentPool.length;
    }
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

    const assignedOwner = assignmentPool[rotationIdx];
    const assistedRep =
      assignmentPool.length > 1
        ? assignmentPool[(rotationIdx + 1) % assignmentPool.length]
        : null;
    rotationIdx = (rotationIdx + 1) % assignmentPool.length;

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
    const preferredDate =
      parseCalendarDateIso(row.preferred_date) ||
      parseCalendarDateIso(row.service_date) ||
      parseCalendarDateIso(row.booking_date) ||
      parseCalendarDateIso(row.date) ||
      parseCalendarDateIso(row.when_needed) ||
      parseCalendarDateIso(row.notes) ||
      parseCalendarDateIso(row.additional_info) ||
      (row.preferred_date || row.service_date || row.booking_date || "").trim() ||
      null;
    const rawNotes = buildQuoteNotes(row) || "";
    const notes =
      preferredDate && !rawNotes.includes(preferredDate)
        ? [rawNotes, `Preferred Date: ${preferredDate}`].filter(Boolean).join(" | ")
        : rawNotes || null;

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
      leadOwnerId: assignedOwner.id,
      convertedById: null,
      assistedById: assistedRep?.id || null,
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
      authorId: assignedOwner.id,
      type: "NOTE",
      summary: `Auto-imported website quote (${leadSource})${quotedAmount > 0 ? ` — Est. A$${quotedAmount.toFixed(2)} incl. GST` : ""}. Service matched: ${matchedService}. Auto-assigned to ${assignedOwner.name}${assistedRep ? ` (Assisted: ${assistedRep.name})` : ""}.${notes ? ` Details: ${notes}` : ""}`,
      shiftLabel: "Website Quote",
      createdAt: now,
    });

    await logAudit(db, {
      actorId: assignedOwner.id,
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
        assignedOwnerId: assignedOwner.id,
        assignedOwnerName: assignedOwner.name,
        assistedById: assistedRep?.id || null,
      },
    });

    // Notify Sales Reps (AM & PM) + Managers/Owners in-app
    for (const rep of salesRepUsers) {
      const isPrimary = rep.id === assignedOwner.id;
      await sendNotification(db, {
        channel: "IN_APP",
        recipientUserId: rep.id,
        eventType: "LEAD_ASSIGNED",
        title: isPrimary
          ? `Assigned Website Lead: ${leadId} (${customerName})`
          : `New Website Lead: ${leadId} (${customerName})`,
        message: `${matchedService} in ${serviceArea}${quotedAmount > 0 ? ` • Est. A$${quotedAmount.toFixed(2)}` : ""} — Owner: ${assignedOwner.name} (${leadSource}).`,
        entityType: "LEAD",
        entityId: leadId,
      });
    }
    await notifyManagersAndOwners(db, {
      eventType: "LEAD_ASSIGNED",
      title: `New Website Lead: ${leadId} (${customerName})`,
      message: `${matchedService} in ${serviceArea}${quotedAmount > 0 ? ` • Est. A$${quotedAmount.toFixed(2)}` : ""} assigned to ${assignedOwner.name} (${leadSource}).`,
      entityType: "LEAD",
      entityId: leadId,
    });

    // Email assigned Sales Rep (and assisting rep if any) from no-reply@squeakycrm.com with direct lead link
    await sendStaffTaskAssignedEmail(db, {
      recipientUserId: assignedOwner.id,
      recipientEmail: assignedOwner.email,
      recipientName: assignedOwner.name,
      taskType: "New Website Lead Assigned",
      taskTitle: `${customerName} — ${matchedService}`,
      taskRef: leadId,
      summary: `${matchedService} at ${address} (${serviceArea})${quotedAmount > 0 ? ` • Est. A$${quotedAmount.toFixed(2)} incl. GST` : ""} via ${leadSource}.`,
      scheduleOrDue: preferredDate,
      assignedBy: leadSource,
      directPath: `/leads/${leadId}`,
      ctaLabel: "Open Lead in CRM",
      entityType: "LEAD",
      entityId: leadId,
    });
    if (assistedRep && assistedRep.id !== assignedOwner.id) {
      await sendStaffTaskAssignedEmail(db, {
        recipientUserId: assistedRep.id,
        recipientEmail: assistedRep.email,
        recipientName: assistedRep.name,
        taskType: "Website Lead — Assisting Rep",
        taskTitle: `${customerName} — ${matchedService}`,
        taskRef: leadId,
        summary: `Assigned to ${assignedOwner.name} with you as Assisting Rep (${matchedService}, ${serviceArea}).`,
        scheduleOrDue: preferredDate,
        assignedBy: leadSource,
        directPath: `/leads/${leadId}`,
        ctaLabel: "Open Lead in CRM",
        entityType: "LEAD",
        entityId: leadId,
      });
    }

    // For End of Lease, House, Airbnb & Carpet website leads with email + price, auto-send the official Quote PDF immediately.
    // Otherwise, send the standard Thank-You email from info@squeakykleaners.com.au.
    // Always show the exact original website form service name in customer emails/PDFs (without altering CRM categories).
    const emailServiceLabel =
      (row.service || row.service_type || "").trim() || matchedService;
    let autoQuoteSent = false;
    if (email && email.includes("@")) {
      try {
        const autoRes = await maybeAutoSendLeadQuote(db, {
          leadId,
          actorId: assignedOwner.id,
          customerName,
          email,
          phone,
          serviceType: emailServiceLabel,
          serviceAddress: address,
          preferredDate,
          notes,
          quotedAmount,
          sourceLabel: leadSource,
        });
        autoQuoteSent = autoRes.sent;
      } catch {
        // Non-fatal: fall back to standard thank-you email
      }

      if (!autoQuoteSent) {
        try {
          const thankYou = buildLeadInquiryThankYouEmail({
            customerName,
            leadId,
            serviceType: emailServiceLabel,
            serviceAddress: address,
            serviceArea,
            preferredDate,
          });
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
    }

    // Send ONLY ONE SMS: if an auto-quote SMS was already sent above, do NOT send a second Thank-You SMS.
    if (phone && !autoQuoteSent) {
      await sendLeadThankYouSms(db, {
        leadId,
        customerName,
        phone,
        serviceType: emailServiceLabel,
      });
    }

    leadIds.push(leadId);
  }

  return { synced: leadIds.length, leadIds };
}
