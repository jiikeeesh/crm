import { eq, sql } from "drizzle-orm";
import type { Database } from "./index";
import {
  cleaners,
  commissionRules,
  groupPermissions,
  groups,
  integrationSettings,
  sequences,
  serviceTypes,
  userGroups,
  users,
} from "./schema";
import { DEFAULT_GROUP_PERMISSIONS, type GroupId } from "@/lib/rbac";
import { SQUEAKY_KLEANERS_SERVICES } from "@/lib/services";
import { hashPassword } from "@/lib/auth";

let isBootstrapped = false;

export async function ensureSeeded(db: Database): Promise<void> {
  if (isBootstrapped) return;

  // Fast single-query check: if users already exist, DB is already bootstrapped
  const existingUsers = await db
    .select({ count: sql<number>`count(*)` })
    .from(users);

  if ((existingUsers[0]?.count ?? 0) > 0) {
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

  // 3b. Default Integration Settings (SMS/WhatsApp + Payment Provider)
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

  // 4. Bootstrap Staff Accounts (only runs when users table was empty)
  {
    const passwordHash = await hashPassword("password123");

    const starterUsers = [
      {
        id: "USR-001",
        staffCode: "OWN-001",
        username: "elena",
        email: "owner@squeakykleaners.com",
        name: "Elena Vance (Owner)",
        shift: "ANY",
        commissionRate: 0.0,
        groupId: "OWNER" as GroupId,
      },
      {
        id: "USR-002",
        staffCode: "MGR-001",
        username: "marcus",
        email: "manager@squeakykleaners.com",
        name: "Marcus Chen (Manager)",
        shift: "ANY",
        commissionRate: 0.05,
        groupId: "MANAGER" as GroupId,
      },
      {
        id: "USR-003",
        staffCode: "SLS-001",
        username: "priya",
        email: "rep1@squeakykleaners.com",
        name: "Priya Nair (Rep 1 - AM)",
        shift: "AM",
        commissionRate: 0.1,
        groupId: "SALES_REP" as GroupId,
      },
      {
        id: "USR-004",
        staffCode: "SLS-002",
        username: "jordan",
        email: "rep2@squeakykleaners.com",
        name: "Jordan Brooks (Rep 2 - PM)",
        shift: "PM",
        commissionRate: 0.1,
        groupId: "SALES_REP" as GroupId,
      },
      {
        id: "USR-005",
        staffCode: "CLN-001",
        username: "maria",
        email: "cleaner1@squeakykleaners.com",
        name: "Maria Gonzalez (Cleaner)",
        shift: "ANY",
        commissionRate: 0.0,
        groupId: "CLEANER" as GroupId,
      },
    ];

    for (const u of starterUsers) {
      await db
        .insert(users)
        .values({
          id: u.id,
          staffCode: u.staffCode,
          username: u.username,
          email: u.email,
          name: u.name,
          passwordHash,
          shift: u.shift,
          commissionRate: u.commissionRate,
          isActive: true,
          createdAt: now,
        })
        .onConflictDoNothing();

      await db
        .insert(userGroups)
        .values({ userId: u.id, groupId: u.groupId })
        .onConflictDoNothing();
    }

    // Link starter Cleaner profile to CLN-001 login
    await db
      .insert(cleaners)
      .values({
        id: "CLN-001",
        userId: "USR-005",
        name: "Maria Gonzalez",
        phone: "+61 400 000 001",
        email: "cleaner1@squeakykleaners.com",
        serviceAreas: "Greater Sydney",
        availability: "Mon-Sat 8:00 AM - 6:00 PM",
        agreedRate: 140,
        rateType: "FLAT",
        isActive: true,
        notes: "Starter cleaner profile",
        createdAt: now,
      })
      .onConflictDoNothing();

    await db
      .update(commissionRules)
      .set({ approvedById: "USR-001" })
      .where(eq(commissionRules.id, "DEFAULT"));
  }

  // 5. Initialize ID Sequences cleanly
  const seqRows = [
    { key: "USER", prefix: "USR-", padLength: 3, nextValue: 6 },
    { key: "CODE_OWNER", prefix: "OWN-", padLength: 3, nextValue: 2 },
    { key: "CODE_MANAGER", prefix: "MGR-", padLength: 3, nextValue: 2 },
    { key: "CODE_SALES", prefix: "SLS-", padLength: 3, nextValue: 3 },
    { key: "CODE_CLEANER", prefix: "CLN-", padLength: 3, nextValue: 2 },
    { key: "CLEANER", prefix: "CLN-", padLength: 3, nextValue: 2 },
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
    { key: "SERVICE_TYPE", prefix: "SVC-", padLength: 3, nextValue: 24 },
  ];

  for (const s of seqRows) {
    await db.insert(sequences).values(s).onConflictDoNothing();
  }

  isBootstrapped = true;
}
