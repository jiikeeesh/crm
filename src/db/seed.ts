import { sql } from "drizzle-orm";
import type { Database } from "./index";
import {
  commissionRules,
  groupPermissions,
  groups,
  integrationSettings,
  sequences,
  serviceTypes,
} from "./schema";
import { DEFAULT_GROUP_PERMISSIONS, type GroupId } from "@/lib/rbac";
import { SQUEAKY_KLEANERS_SERVICES } from "@/lib/services";

let isBootstrapped = false;

/**
 * Ensures core system configuration (RBAC groups/permissions, official Squeaky Kleaners
 * service types, default commission & integration settings, and ID sequences) exists.
 * Does NOT seed any demo users, leads, jobs, or payments.
 */
export async function ensureSeeded(db: Database): Promise<void> {
  if (isBootstrapped) return;

  // Fast single-query check: if core groups & services are present, skip bootstrapping
  const existingGroups = await db
    .select({ count: sql<number>`count(*)` })
    .from(groups);

  if ((existingGroups[0]?.count ?? 0) >= 4) {
    isBootstrapped = true;
    return;
  }

  const now = new Date().toISOString();

  // 1. Role Groups & Permissions (Windows-style RBAC)
  const groupDefs: { id: GroupId; name: string; description: string }[] = [
    {
      id: "OWNER",
      name: "Owner",
      description: "Full administrative, financial, RBAC, and operational access",
    },
    {
      id: "MANAGER",
      name: "Manager",
      description:
        "Deposit verification, exceptions, job dispatch, cleaner directory, finance & reconciliation",
    },
    {
      id: "SALES_REP",
      name: "Sales Representative",
      description:
        "Shared lead pipeline, shift activity logging, deposit submission, job dispatch requests",
    },
    {
      id: "CLEANER",
      name: "Cleaner",
      description:
        "Cleaner Portal access: receive job offers from Owner/Manager and Accept or Decline jobs",
    },
    {
      id: "DESIGN",
      name: "Design",
      description:
        "Websites & SEO access: manage Website & SEO tasks, due dates, and follow-up comments",
    },
  ];

  for (const g of groupDefs) {
    await db
      .insert(groups)
      .values({ ...g, createdAt: now })
      .onConflictDoNothing();

    for (const perm of DEFAULT_GROUP_PERMISSIONS[g.id]) {
      await db
        .insert(groupPermissions)
        .values({ groupId: g.id, permission: perm })
        .onConflictDoNothing();
    }
  }

  // 2. Official Squeaky Kleaners Service Types (23 services across 5 sections)
  for (const s of SQUEAKY_KLEANERS_SERVICES) {
    await db
      .insert(serviceTypes)
      .values({
        id: s.id,
        category: s.category,
        name: s.name,
        description: s.description,
        isActive: true,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  // 3. Default Approved Commission Split Rule
  await db
    .insert(commissionRules)
    .values({
      id: "DEFAULT",
      name: "Standard Shared-Shift Commission Split",
      ownerSharePct: 30,
      converterSharePct: 50,
      assistantSharePct: 20,
      requireFinalPayment: true,
      isApproved: true,
      approvedById: null,
      approvedAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  // 4. Default Integration Settings (SMS/WhatsApp + Payment Provider)
  await db
    .insert(integrationSettings)
    .values({
      id: "DEFAULT",
      messagingProvider: "NONE",
      notifyCustomerBooking: true,
      notifyCleanerDispatch: true,
      paymentProvider: "PAYID_MANUAL",
      paymentProviderApproved: true,
      payIdIdentifier: "pay@squeakykleaners.com.au",
      updatedAt: now,
    })
    .onConflictDoNothing();

  // 5. Initialize ID Sequences cleanly starting at 1
  const seqRows = [
    { key: "USER", prefix: "USR-", padLength: 3, nextValue: 1 },
    { key: "CODE_DEVELOPER", prefix: "DEV-", padLength: 3, nextValue: 2 },
    { key: "CODE_OWNER", prefix: "OWN-", padLength: 3, nextValue: 1 },
    { key: "CODE_MANAGER", prefix: "MGR-", padLength: 3, nextValue: 1 },
    { key: "CODE_SALES", prefix: "SLS-", padLength: 3, nextValue: 1 },
    { key: "CODE_CLEANER", prefix: "CLN-", padLength: 3, nextValue: 1 },
    { key: "CODE_DESIGN", prefix: "DSN-", padLength: 3, nextValue: 1 },
    { key: "CLEANER", prefix: "CLN-", padLength: 3, nextValue: 1 },
    { key: "LEAD", prefix: "SK-L", padLength: 3, nextValue: 1 },
    { key: "ACTIVITY", prefix: "ACT-", padLength: 4, nextValue: 1 },
    { key: "JOB", prefix: "JOB-", padLength: 3, nextValue: 1 },
    { key: "PAYMENT", prefix: "PAY-", padLength: 3, nextValue: 1 },
    { key: "AUDIT", prefix: "AUD-", padLength: 4, nextValue: 1 },
    { key: "DISPATCH_REQ", prefix: "REQ-", padLength: 3, nextValue: 1 },
    { key: "DELETION_REQ", prefix: "DEL-", padLength: 3, nextValue: 1 },
    { key: "COMMISSION", prefix: "COM-", padLength: 3, nextValue: 1 },
    { key: "NOTIFICATION", prefix: "NTF-", padLength: 4, nextValue: 1 },
    { key: "PAYMENT_LINK", prefix: "PLK-", padLength: 3, nextValue: 1 },
    { key: "JOB_PHOTO", prefix: "PHO-", padLength: 4, nextValue: 1 },
    { key: "WEB_SEO_TASK", prefix: "WEB-", padLength: 3, nextValue: 1 },
    { key: "WEB_SEO_COMMENT", prefix: "WCM-", padLength: 4, nextValue: 1 },
    { key: "WEB_SEO_ATTACHMENT", prefix: "WAT-", padLength: 4, nextValue: 1 },
    { key: "CONTRACT", prefix: "CTR-", padLength: 3, nextValue: 1 },
    { key: "SERVICE_TYPE", prefix: "SVC-", padLength: 3, nextValue: 24 },
  ];

  for (const s of seqRows) {
    await db.insert(sequences).values(s).onConflictDoNothing();
  }

  isBootstrapped = true;
}
