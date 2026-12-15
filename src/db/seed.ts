import { eq, sql } from "drizzle-orm";
import type { Database } from "./index";
import {
  auditLogs,
  cleaners,
  commissionRules,
  groupPermissions,
  groups,
  jobs,
  leadActivities,
  leads,
  payments,
  sequences,
  serviceTypes,
  userGroups,
  users,
} from "./schema";
import { DEFAULT_GROUP_PERMISSIONS, type GroupId } from "@/lib/rbac";
import { hashPassword } from "@/lib/auth";

export async function ensureSeeded(db: Database): Promise<void> {
  const now = new Date();
  const iso = (offsetHours: number) =>
    new Date(now.getTime() + offsetHours * 3600_000).toISOString();

  // Always ensure all Role Groups & Permissions exist (idempotent across schema updates)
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
      .values({ ...g, createdAt: iso(-72) })
      .onConflictDoNothing();

    for (const perm of DEFAULT_GROUP_PERMISSIONS[g.id]) {
      await db
        .insert(groupPermissions)
        .values({ groupId: g.id, permission: perm })
        .onConflictDoNothing();
    }
  }

  // Self-healing columns for existing local/dev D1 databases
  try {
    await db.run(sql`ALTER TABLE "users" ADD COLUMN "staff_code" text`);
  } catch {
    // Column already exists
  }
  try {
    await db.run(sql`ALTER TABLE "users" ADD COLUMN "username" text`);
  } catch {
    // Column already exists
  }

  // Migrate any previously seeded demo emails from sparkleclean.crm -> squeakykleaners.com
  await db.run(sql`
    UPDATE "users"
    SET "email" = REPLACE("email", '@sparkleclean.crm', '@squeakykleaners.com')
    WHERE "email" LIKE '%@sparkleclean.crm'
  `);

  // Ensure seeded users have role-specific unique staff codes & usernames
  const demoCodeBackfills = [
    { id: "USR-001", staffCode: "OWN-001", username: "elena" },
    { id: "USR-002", staffCode: "MGR-001", username: "marcus" },
    { id: "USR-003", staffCode: "SLS-001", username: "priya" },
    { id: "USR-004", staffCode: "SLS-002", username: "jordan" },
    { id: "USR-005", staffCode: "CLN-001", username: "maria" },
    { id: "USR-006", staffCode: "CLN-002", username: "devon" },
  ];
  for (const b of demoCodeBackfills) {
    await db
      .update(users)
      .set({ staffCode: b.staffCode, username: b.username })
      .where(eq(users.id, b.id));
  }

  const roleCodeSeqs = [
    { key: "CODE_OWNER", prefix: "OWN-", padLength: 3, nextValue: 2 },
    { key: "CODE_MANAGER", prefix: "MGR-", padLength: 3, nextValue: 2 },
    { key: "CODE_SALES", prefix: "SLS-", padLength: 3, nextValue: 3 },
    { key: "CODE_CLEANER", prefix: "CLN-", padLength: 3, nextValue: 3 },
  ];
  for (const s of roleCodeSeqs) {
    await db.insert(sequences).values(s).onConflictDoNothing();
  }

  // Ensure demo Cleaner login accounts exist even if DB was previously seeded
  const cleaner1Exists = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "cleaner1@squeakykleaners.com"))
    .limit(1);

  if (cleaner1Exists.length === 0) {
    const cleanerPass = await hashPassword("password123");
    const cleanerUsers = [
      {
        id: "USR-005",
        staffCode: "CLN-001",
        username: "maria",
        email: "cleaner1@squeakykleaners.com",
        name: "Maria Gonzalez (Cleaner)",
        cleanerId: "CLN-001",
      },
      {
        id: "USR-006",
        staffCode: "CLN-002",
        username: "devon",
        email: "cleaner2@squeakykleaners.com",
        name: "Devon Carter (Cleaner)",
        cleanerId: "CLN-002",
      },
    ];
    for (const cu of cleanerUsers) {
      await db
        .insert(users)
        .values({
          id: cu.id,
          staffCode: cu.staffCode,
          username: cu.username,
          email: cu.email,
          name: cu.name,
          passwordHash: cleanerPass,
          commissionRate: 0,
          isActive: true,
          createdAt: iso(-60),
        })
        .onConflictDoNothing();

      await db
        .insert(userGroups)
        .values({ userId: cu.id, groupId: "CLEANER" })
        .onConflictDoNothing();

      await db
        .update(cleaners)
        .set({ userId: cu.id })
        .where(eq(cleaners.id, cu.cleanerId));
    }
  }

  // Always ensure default Service Types table & rows exist (idempotent & self-healing in dev)
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS "service_types" (
      "id" text PRIMARY KEY NOT NULL,
      "name" text NOT NULL UNIQUE,
      "default_price" real DEFAULT 0 NOT NULL,
      "description" text,
      "is_active" integer DEFAULT true NOT NULL,
      "created_at" text NOT NULL
    )
  `);

  const existingServiceTypes = await db
    .select({ count: sql<number>`count(*)` })
    .from(serviceTypes);

  if ((existingServiceTypes[0]?.count ?? 0) === 0) {
    const defaultServices = [
      {
        id: "SVC-001",
        name: "Standard Clean",
        defaultPrice: 200,
        description: "Regular upkeep cleaning for bedrooms, bathrooms, kitchen & living areas.",
      },
      {
        id: "SVC-002",
        name: "Deep Clean",
        defaultPrice: 320,
        description: "Thorough top-to-bottom cleaning including baseboards, vents & appliances.",
      },
      {
        id: "SVC-003",
        name: "Move-Out Clean",
        defaultPrice: 450,
        description: "Full empty-home turnover clean inside cabinets, closets, oven & fridge.",
      },
      {
        id: "SVC-004",
        name: "Post-Construction",
        defaultPrice: 600,
        description: "Heavy dust removal and detail clean after renovation or remodeling.",
      },
    ];
    for (const s of defaultServices) {
      await db
        .insert(serviceTypes)
        .values({ ...s, isActive: true, createdAt: iso(-72) })
        .onConflictDoNothing();
    }
    await db
      .insert(sequences)
      .values({ key: "SERVICE_TYPE", prefix: "SVC-", padLength: 3, nextValue: 5 })
      .onConflictDoNothing();
  }

  // Always ensure Phase 2 tables exist (self-healing in dev) & default approved commission rule
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS "commission_rules" (
      "id" text PRIMARY KEY NOT NULL,
      "name" text NOT NULL,
      "owner_share_pct" real DEFAULT 30 NOT NULL,
      "converter_share_pct" real DEFAULT 50 NOT NULL,
      "assistant_share_pct" real DEFAULT 20 NOT NULL,
      "require_final_payment" integer DEFAULT true NOT NULL,
      "is_approved" integer DEFAULT true NOT NULL,
      "approved_by_id" text REFERENCES "users"("id"),
      "approved_at" text,
      "updated_at" text NOT NULL
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS "commission_entries" (
      "id" text PRIMARY KEY NOT NULL,
      "job_id" text NOT NULL REFERENCES "jobs"("id") ON DELETE cascade,
      "lead_id" text NOT NULL REFERENCES "leads"("id"),
      "user_id" text NOT NULL REFERENCES "users"("id"),
      "role" text NOT NULL,
      "share_pct" real NOT NULL,
      "amount" real NOT NULL,
      "status" text DEFAULT 'LOCKED_PENDING_PAYMENT' NOT NULL,
      "paid_by_id" text REFERENCES "users"("id"),
      "paid_at" text,
      "created_at" text NOT NULL
    )
  `);

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS "notifications" (
      "id" text PRIMARY KEY NOT NULL,
      "channel" text DEFAULT 'IN_APP' NOT NULL,
      "recipient_user_id" text REFERENCES "users"("id"),
      "recipient_contact" text,
      "event_type" text NOT NULL,
      "title" text NOT NULL,
      "message" text NOT NULL,
      "entity_type" text,
      "entity_id" text,
      "status" text DEFAULT 'SENT' NOT NULL,
      "provider_response" text,
      "created_at" text NOT NULL
    )
  `);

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
      approvedById: "USR-001",
      approvedAt: iso(-72),
      updatedAt: iso(-72),
    })
    .onConflictDoNothing();

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS "deletion_requests" (
      "id" text PRIMARY KEY NOT NULL,
      "entity_type" text NOT NULL,
      "entity_id" text NOT NULL,
      "entity_label" text NOT NULL,
      "requested_by_id" text NOT NULL REFERENCES "users"("id"),
      "target_role" text DEFAULT 'OWNER' NOT NULL,
      "reason" text NOT NULL,
      "status" text DEFAULT 'PENDING' NOT NULL,
      "reviewed_by_id" text REFERENCES "users"("id"),
      "reviewed_at" text,
      "created_at" text NOT NULL
    )
  `);

  const existingCoreUsers = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.id, "USR-001"));

  if ((existingCoreUsers[0]?.count ?? 0) > 0) {
    return;
  }

  // 2. Demo Users (all use password: "password123")
  const passwordHash = await hashPassword("password123");

  const seedUsers = [
    {
      id: "USR-001",
      staffCode: "OWN-001",
      username: "elena",
      email: "owner@squeakykleaners.com",
      name: "Elena Vance (Owner)",
      commissionRate: 0.0,
      groupId: "OWNER" as GroupId,
    },
    {
      id: "USR-002",
      staffCode: "MGR-001",
      username: "marcus",
      email: "manager@squeakykleaners.com",
      name: "Marcus Chen (Manager)",
      commissionRate: 0.05,
      groupId: "MANAGER" as GroupId,
    },
    {
      id: "USR-003",
      staffCode: "SLS-001",
      username: "priya",
      email: "rep1@squeakykleaners.com",
      name: "Priya Nair (Rep 1 - AM)",
      commissionRate: 0.1,
      groupId: "SALES_REP" as GroupId,
    },
    {
      id: "USR-004",
      staffCode: "SLS-002",
      username: "jordan",
      email: "rep2@squeakykleaners.com",
      name: "Jordan Brooks (Rep 2 - PM)",
      commissionRate: 0.1,
      groupId: "SALES_REP" as GroupId,
    },
  ];

  for (const u of seedUsers) {
    await db
      .insert(users)
      .values({
        id: u.id,
        staffCode: u.staffCode,
        username: u.username,
        email: u.email,
        name: u.name,
        passwordHash,
        commissionRate: u.commissionRate,
        isActive: true,
        createdAt: iso(-72),
      })
      .onConflictDoNothing();

    await db
      .insert(userGroups)
      .values({ userId: u.id, groupId: u.groupId })
      .onConflictDoNothing();
  }

  // 3. Cleaners
  const seedCleaners = [
    {
      id: "CLN-001",
      userId: "USR-005",
      name: "Maria Gonzalez",
      phone: "+1 (555) 201-8834",
      email: "maria.g@cleaners.local",
      serviceAreas: "Downtown, Midtown, Westside",
      availability: "Mon-Sat 8:00 AM - 6:00 PM",
      agreedRate: 140,
      rateType: "FLAT",
      notes: "Deep clean & move-out specialist. Brings eco-friendly supplies.",
    },
    {
      id: "CLN-002",
      userId: "USR-006",
      name: "Devon Carter",
      phone: "+1 (555) 201-9912",
      email: "devon.c@cleaners.local",
      serviceAreas: "Northgate, Eastside, Midtown",
      availability: "Tue-Sun 9:00 AM - 7:00 PM",
      agreedRate: 35,
      rateType: "HOURLY",
      notes: "Strong for post-construction and large homes.",
    },
    {
      id: "CLN-003",
      userId: null,
      name: "Sora Takahashi",
      phone: "+1 (555) 201-4470",
      email: "sora.t@cleaners.local",
      serviceAreas: "Downtown, Harborview, Southbay",
      availability: "Mon-Fri 7:30 AM - 4:30 PM",
      agreedRate: 60,
      rateType: "PERCENTAGE",
      notes: "60% contractor split. Reliable morning availability.",
    },
  ];

  for (const c of seedCleaners) {
    await db
      .insert(cleaners)
      .values({ ...c, isActive: true, createdAt: iso(-60) })
      .onConflictDoNothing();
  }

  // 4. Leads (One record, one ID: SK-L001 .. SK-L004)
  const seedLeads = [
    {
      id: "SK-L001",
      customerName: "Claire Holloway",
      phone: "+1 (555) 890-1122",
      email: "claire.holloway@example.com",
      address: "412 Maplewood Ave, Apt 4B",
      serviceArea: "Midtown",
      serviceType: "Deep Clean",
      quotedAmount: 360,
      preferredDate: iso(24).slice(0, 10),
      status: "BOOKED",
      nextFollowUpAt: null,
      leadOwnerId: "USR-003",
      convertedById: "USR-004",
      assistedById: "USR-003",
      depositRequired: 100,
      depositStatus: "VERIFIED",
      depositAmount: 100,
      depositReference: "ZELLE-998412",
      depositVerifiedById: "USR-002",
      depositVerifiedAt: iso(-18),
      depositExceptionReason: null,
      notes: "2BR/2BA deep clean + oven interior. Rep 1 qualified AM, Rep 2 closed PM.",
      createdAt: iso(-48),
      updatedAt: iso(-18),
    },
    {
      id: "SK-L002",
      customerName: "David Kowalski",
      phone: "+1 (555) 890-3344",
      email: "dkowalski@example.com",
      address: "88 Harborview Blvd",
      serviceArea: "Harborview",
      serviceType: "Move-Out Clean",
      quotedAmount: 480,
      preferredDate: iso(48).slice(0, 10),
      status: "BOOKED",
      nextFollowUpAt: null,
      leadOwnerId: "USR-003",
      convertedById: "USR-003",
      assistedById: null,
      depositRequired: 100,
      depositStatus: "VERIFIED",
      depositAmount: 100,
      depositReference: "STRIPE-CH-4410",
      depositVerifiedById: "USR-002",
      depositVerifiedAt: iso(-10),
      depositExceptionReason: null,
      notes: "Empty 3BR townhouse, key in lockbox #4021.",
      createdAt: iso(-36),
      updatedAt: iso(-10),
    },
    {
      id: "SK-L003",
      customerName: "Amara Osei",
      phone: "+1 (555) 890-5566",
      email: "amara.osei@example.com",
      address: "1905 Westside Terrace",
      serviceArea: "Westside",
      serviceType: "Deep Clean",
      quotedAmount: 320,
      preferredDate: iso(72).slice(0, 10),
      status: "DEPOSIT_PENDING",
      nextFollowUpAt: iso(4),
      leadOwnerId: "USR-004",
      convertedById: null,
      assistedById: "USR-003",
      depositRequired: 100,
      depositStatus: "SUBMITTED",
      depositAmount: 100,
      depositReference: "VENMO-77219",
      depositVerifiedById: null,
      depositVerifiedAt: null,
      depositExceptionReason: null,
      notes: "Customer sent $100 Venmo screenshot. Awaiting manager verification to book.",
      createdAt: iso(-20),
      updatedAt: iso(-3),
    },
    {
      id: "SK-L004",
      customerName: "Nathaniel Ross",
      phone: "+1 (555) 890-7788",
      email: "n.ross@example.com",
      address: "774 Northgate Pkwy",
      serviceArea: "Northgate",
      serviceType: "Post-Construction",
      quotedAmount: 650,
      preferredDate: iso(96).slice(0, 10),
      status: "FOLLOW_UP",
      nextFollowUpAt: iso(-6), // Overdue follow-up!
      leadOwnerId: "USR-003",
      convertedById: null,
      assistedById: null,
      depositRequired: 100,
      depositStatus: "UNPAID",
      depositAmount: 0,
      depositReference: null,
      depositVerifiedById: null,
      depositVerifiedAt: null,
      depositExceptionReason: null,
      notes: "Quoted $650 for post-renovation dust removal. Waiting on contractor finish date.",
      createdAt: iso(-30),
      updatedAt: iso(-14),
    },
  ];

  for (const l of seedLeads) {
    await db.insert(leads).values(l).onConflictDoNothing();
  }

  // 5. Shared Shift Activities
  const seedActivities = [
    {
      id: "ACT-0001",
      leadId: "SK-L001",
      authorId: "USR-003",
      type: "CALL",
      summary: "Spoke with Claire. Quoted $360 for 2BR deep clean + oven. She will confirm tonight.",
      shiftLabel: "Morning Shift",
      nextFollowUpAt: iso(-24),
      createdAt: iso(-44),
    },
    {
      id: "ACT-0002",
      leadId: "SK-L001",
      authorId: "USR-004",
      type: "WHATSAPP",
      summary: "Evening shift follow-up: Claire confirmed slot and sent $100 Zelle deposit (ZELLE-998412).",
      shiftLabel: "Evening Shift",
      nextFollowUpAt: null,
      createdAt: iso(-20),
    },
    {
      id: "ACT-0003",
      leadId: "SK-L001",
      authorId: "USR-002",
      type: "DEPOSIT",
      summary: "Verified $100 Zelle deposit (ZELLE-998412) and confirmed booking -> JOB-001.",
      shiftLabel: "Manager Desk",
      nextFollowUpAt: null,
      createdAt: iso(-18),
    },
    {
      id: "ACT-0004",
      leadId: "SK-L003",
      authorId: "USR-004",
      type: "DEPOSIT",
      summary: "Customer submitted $100 Venmo deposit (VENMO-77219). Pending manager verification.",
      shiftLabel: "Evening Shift",
      nextFollowUpAt: iso(4),
      createdAt: iso(-3),
    },
    {
      id: "ACT-0005",
      leadId: "SK-L004",
      authorId: "USR-003",
      type: "FOLLOW_UP",
      summary: "Left voicemail with quote details ($650). Follow up required.",
      shiftLabel: "Morning Shift",
      nextFollowUpAt: iso(-6),
      createdAt: iso(-14),
    },
  ];

  for (const a of seedActivities) {
    await db.insert(leadActivities).values(a).onConflictDoNothing();
  }

  // 6. Jobs
  const seedJobs = [
    {
      id: "JOB-001",
      leadId: "SK-L001",
      cleanerId: "CLN-001",
      scheduledDate: iso(-2).slice(0, 10),
      scheduledTime: "09:00",
      serviceAddress: "412 Maplewood Ave, Apt 4B",
      serviceType: "Deep Clean",
      totalAmount: 360,
      status: "JOB_COMPLETED",
      paymentStatus: "CASH_HELD_BY_CLEANER",
      cleanerNotifiedAt: iso(-16),
      cleanerNotifiedById: "USR-002",
      cleanerNotificationChannel: "WhatsApp",
      cleanerPayoutAmount: 140,
      commissionAmount: 36,
      commissionPaid: false,
      notes: "Cleaner collected $260 cash balance on site. Pending daily handover reconciliation.",
      createdAt: iso(-18),
      updatedAt: iso(-1),
    },
    {
      id: "JOB-002",
      leadId: "SK-L002",
      cleanerId: null, // Unassigned job!
      scheduledDate: iso(48).slice(0, 10),
      scheduledTime: "10:30",
      serviceAddress: "88 Harborview Blvd",
      serviceType: "Move-Out Clean",
      totalAmount: 480,
      status: "BOOKING_CONFIRMED",
      paymentStatus: "DEPOSIT_PAID",
      cleanerNotifiedAt: null,
      cleanerNotifiedById: null,
      cleanerNotificationChannel: null,
      cleanerPayoutAmount: 0,
      commissionAmount: 48,
      commissionPaid: false,
      notes: "Needs cleaner assignment for Harborview area.",
      createdAt: iso(-10),
      updatedAt: iso(-10),
    },
  ];

  for (const j of seedJobs) {
    await db.insert(jobs).values(j).onConflictDoNothing();
  }

  // 7. Payments (Immutable ledger)
  const seedPayments = [
    {
      id: "PAY-001",
      jobId: "JOB-001",
      leadId: "SK-L001",
      kind: "DEPOSIT",
      method: "ONLINE",
      amount: 100,
      status: "VERIFIED",
      reference: "ZELLE-998412",
      notes: "Advance $100 deposit verified by manager",
      isLocked: true,
      adjustsPaymentId: null,
      recordedById: "USR-002",
      recordedAt: iso(-18),
      handoverVerifiedById: null,
      handoverVerifiedAt: null,
    },
    {
      id: "PAY-002",
      jobId: "JOB-001",
      leadId: "SK-L001",
      kind: "BALANCE",
      method: "CASH_TO_CLEANER",
      amount: 260,
      status: "CASH_HELD_BY_CLEANER",
      reference: "CASH-ON-SITE",
      notes: "Collected by Maria Gonzalez upon completion. Remittance pending.",
      isLocked: true,
      adjustsPaymentId: null,
      recordedById: "USR-002",
      recordedAt: iso(-1),
      handoverVerifiedById: null,
      handoverVerifiedAt: null,
    },
    {
      id: "PAY-003",
      jobId: "JOB-002",
      leadId: "SK-L002",
      kind: "DEPOSIT",
      method: "ONLINE",
      amount: 100,
      status: "VERIFIED",
      reference: "STRIPE-CH-4410",
      notes: "Advance $100 deposit verified by manager",
      isLocked: true,
      adjustsPaymentId: null,
      recordedById: "USR-002",
      recordedAt: iso(-10),
      handoverVerifiedById: null,
      handoverVerifiedAt: null,
    },
  ];

  for (const p of seedPayments) {
    await db.insert(payments).values(p).onConflictDoNothing();
  }

  // 8. Audit Logs
  const seedAudits = [
    {
      id: "AUD-0001",
      actorId: "USR-002",
      action: "DEPOSIT_VERIFIED",
      entityType: "LEAD",
      entityId: "SK-L001",
      details: JSON.stringify({ amount: 100, reference: "ZELLE-998412", jobId: "JOB-001" }),
      createdAt: iso(-18),
    },
    {
      id: "AUD-0002",
      actorId: "USR-002",
      action: "PAYMENT_RECORDED",
      entityType: "PAYMENT",
      entityId: "PAY-002",
      details: JSON.stringify({
        jobId: "JOB-001",
        method: "CASH_TO_CLEANER",
        amount: 260,
        status: "CASH_HELD_BY_CLEANER",
      }),
      createdAt: iso(-1),
    },
  ];

  for (const a of seedAudits) {
    await db.insert(auditLogs).values(a).onConflictDoNothing();
  }

  // 9. Initialize sequences so next IDs continue cleanly
  const seqRows = [
    { key: "USER", prefix: "USR-", padLength: 3, nextValue: 7 },
    { key: "LEAD", prefix: "SK-L", padLength: 3, nextValue: 5 },
    { key: "ACTIVITY", prefix: "ACT-", padLength: 4, nextValue: 6 },
    { key: "CLEANER", prefix: "CLN-", padLength: 3, nextValue: 4 },
    { key: "JOB", prefix: "JOB-", padLength: 3, nextValue: 3 },
    { key: "PAYMENT", prefix: "PAY-", padLength: 3, nextValue: 4 },
    { key: "AUDIT", prefix: "AUD-", padLength: 4, nextValue: 3 },
    { key: "DISPATCH_REQ", prefix: "REQ-", padLength: 3, nextValue: 1 },
  ];

  for (const s of seqRows) {
    await db.insert(sequences).values(s).onConflictDoNothing();
  }
}
