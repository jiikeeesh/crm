import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
} from "drizzle-orm/sqlite-core";

export const sequences = sqliteTable("sequences", {
  key: text("key").primaryKey(),
  prefix: text("prefix").notNull(),
  padLength: integer("pad_length").notNull().default(3),
  nextValue: integer("next_value").notNull().default(1),
});

export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(), // OWNER, MANAGER, SALES_REP
  name: text("name").notNull(),
  description: text("description").notNull(),
  createdAt: text("created_at").notNull(),
});

export const groupPermissions = sqliteTable(
  "group_permissions",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    permission: text("permission").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.permission] })]
);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(), // USR-001
  staffCode: text("staff_code").unique(), // OWN-001 | MGR-001 | SLS-001 | CLN-001
  username: text("username").unique(), // e.g. elena, marcus, priya, maria
  email: text("email").notNull().unique(),
  phone: text("phone"),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  mustChangePassword: integer("must_change_password", { mode: "boolean" })
    .notNull()
    .default(false),
  shift: text("shift").notNull().default("ANY"), // AM | PM | ANY
  commissionRate: real("commission_rate").notNull().default(0.1),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const userGroups = sqliteTable(
  "user_groups",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.groupId] })]
);

export const leads = sqliteTable("leads", {
  id: text("id").primaryKey(), // SK-L001
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  address: text("address").notNull(),
  serviceArea: text("service_area").notNull(),
  serviceType: text("service_type").notNull(),
  leadSource: text("lead_source").notNull().default("Sales Team"),
  quotedAmount: real("quoted_amount").notNull().default(0),
  preferredDate: text("preferred_date"),
  status: text("status").notNull().default("NEW"),
  // NEW | CONTACTED | FOLLOW_UP | QUOTED | DEPOSIT_PENDING | BOOKED | LOST
  nextFollowUpAt: text("next_follow_up_at"),
  leadOwnerId: text("lead_owner_id")
    .notNull()
    .references(() => users.id),
  convertedById: text("converted_by_id").references(() => users.id),
  assistedById: text("assisted_by_id").references(() => users.id),
  depositRequired: real("deposit_required").notNull().default(100),
  depositStatus: text("deposit_status").notNull().default("UNPAID"),
  // UNPAID | SUBMITTED | VERIFIED | EXCEPTION_APPROVED
  depositAmount: real("deposit_amount").notNull().default(0),
  depositReference: text("deposit_reference"),
  depositVerifiedById: text("deposit_verified_by_id").references(() => users.id),
  depositVerifiedAt: text("deposit_verified_at"),
  depositExceptionReason: text("deposit_exception_reason"),
  quoteApprovalToken: text("quote_approval_token"),
  quoteSentAt: text("quote_sent_at"),
  quoteApprovedAt: text("quote_approved_at"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const leadActivities = sqliteTable("lead_activities", {
  id: text("id").primaryKey(), // ACT-001
  leadId: text("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  authorId: text("author_id")
    .notNull()
    .references(() => users.id),
  type: text("type").notNull(),
  // CALL | SMS | WHATSAPP | EMAIL | NOTE | FOLLOW_UP | STATUS_CHANGE | DEPOSIT
  summary: text("summary").notNull(),
  shiftLabel: text("shift_label"),
  nextFollowUpAt: text("next_follow_up_at"),
  createdAt: text("created_at").notNull(),
});

export const cleaners = sqliteTable("cleaners", {
  id: text("id").primaryKey(), // CLN-001
  userId: text("user_id").references(() => users.id),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  serviceAreas: text("service_areas").notNull(),
  availability: text("availability").notNull(),
  abnStatus: text("abn_status").notNull().default("NOT_REGISTERED"), // REGISTERED | PENDING | NOT_REGISTERED
  abnNumber: text("abn_number"),
  cleaningExperience: text("cleaning_experience"), // e.g. Commercial, Strata, End-of-Lease, Carpet
  agreedRate: real("agreed_rate").notNull().default(35),
  rateType: text("rate_type").notNull().default("PERCENTAGE"), // FLAT | HOURLY | PERCENTAGE
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(), // JOB-001
  leadId: text("lead_id")
    .notNull()
    .unique()
    .references(() => leads.id),
  cleanerId: text("cleaner_id").references(() => cleaners.id),
  offeredCleanerId: text("offered_cleaner_id").references(() => cleaners.id),
  offerStatus: text("offer_status").notNull().default("NONE"),
  // NONE | PENDING_CLEANER | ACCEPTED | DECLINED
  offeredById: text("offered_by_id").references(() => users.id),
  offeredAt: text("offered_at"),
  cleanerResponseAt: text("cleaner_response_at"),
  cleanerDeclineReason: text("cleaner_decline_reason"),
  scheduledDate: text("scheduled_date").notNull(),
  scheduledTime: text("scheduled_time"),
  serviceAddress: text("service_address").notNull(),
  serviceType: text("service_type").notNull(),
  totalAmount: real("total_amount").notNull(),
  status: text("status").notNull().default("BOOKING_CONFIRMED"),
  // BOOKING_CONFIRMED | CLEANER_ASSIGNED | CLEANER_NOTIFIED | CLEANER_ARRIVED | CLEANING_IN_PROGRESS | JOB_COMPLETED | FINAL_PAYMENT_CHECKED | JOB_CLOSED
  paymentStatus: text("payment_status").notNull().default("DEPOSIT_PAID"),
  // UNPAID | DEPOSIT_PAID | PARTIAL | CASH_HELD_BY_CLEANER | REMITTANCE_PENDING | FULLY_PAID
  cleanerNotifiedAt: text("cleaner_notified_at"),
  cleanerNotifiedById: text("cleaner_notified_by_id").references(() => users.id),
  cleanerNotificationChannel: text("cleaner_notification_channel"),
  cleanerPayoutAmount: real("cleaner_payout_amount").notNull().default(0),
  commissionAmount: real("commission_amount").notNull().default(0),
  commissionPaid: integer("commission_paid", { mode: "boolean" })
    .notNull()
    .default(false),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(), // PAY-001
  jobId: text("job_id").references(() => jobs.id),
  leadId: text("lead_id").references(() => leads.id),
  kind: text("kind").notNull(), // DEPOSIT | BALANCE | ADJUSTMENT | REFUND
  method: text("method").notNull(), // ONLINE | CASH_TO_COMPANY | CASH_TO_CLEANER
  amount: real("amount").notNull(),
  status: text("status").notNull(),
  // VERIFIED | CASH_HELD_BY_CLEANER | REMITTANCE_PENDING | REMITTED
  reference: text("reference"),
  notes: text("notes"),
  isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(true),
  adjustsPaymentId: text("adjusts_payment_id"),
  recordedById: text("recorded_by_id")
    .notNull()
    .references(() => users.id),
  recordedAt: text("recorded_at").notNull(),
  handoverVerifiedById: text("handover_verified_by_id").references(
    () => users.id
  ),
  handoverVerifiedAt: text("handover_verified_at"),
});

export const jobDispatchRequests = sqliteTable("job_dispatch_requests", {
  id: text("id").primaryKey(), // REQ-001
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  requestedById: text("requested_by_id")
    .notNull()
    .references(() => users.id),
  preferredCleanerId: text("preferred_cleaner_id").references(() => cleaners.id),
  notes: text("notes"),
  status: text("status").notNull().default("PENDING"),
  // PENDING | DISPATCHED | REJECTED
  handledById: text("handled_by_id").references(() => users.id),
  handledAt: text("handled_at"),
  createdAt: text("created_at").notNull(),
});

export const serviceTypes = sqliteTable("service_types", {
  id: text("id").primaryKey(), // SVC-001
  category: text("category").notNull().default("End of Lease & Residential"),
  name: text("name").notNull().unique(),
  description: text("description"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const commissionRules = sqliteTable("commission_rules", {
  id: text("id").primaryKey(), // DEFAULT
  name: text("name").notNull(),
  ownerSharePct: real("owner_share_pct").notNull().default(30),
  converterSharePct: real("converter_share_pct").notNull().default(50),
  assistantSharePct: real("assistant_share_pct").notNull().default(20),
  requireFinalPayment: integer("require_final_payment", { mode: "boolean" })
    .notNull()
    .default(true),
  isApproved: integer("is_approved", { mode: "boolean" })
    .notNull()
    .default(true),
  approvedById: text("approved_by_id").references(() => users.id),
  approvedAt: text("approved_at"),
  updatedAt: text("updated_at").notNull(),
});

export const commissionEntries = sqliteTable("commission_entries", {
  id: text("id").primaryKey(), // COM-001
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  leadId: text("lead_id")
    .notNull()
    .references(() => leads.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  role: text("role").notNull(), // OWNER | CONVERTER | ASSISTANT
  sharePct: real("share_pct").notNull(),
  amount: real("amount").notNull(),
  status: text("status").notNull().default("LOCKED_PENDING_PAYMENT"),
  // LOCKED_PENDING_PAYMENT | ELIGIBLE | PAID
  paidById: text("paid_by_id").references(() => users.id),
  paidAt: text("paid_at"),
  createdAt: text("created_at").notNull(),
});

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(), // NTF-001
  channel: text("channel").notNull().default("IN_APP"),
  // IN_APP | SMS | WHATSAPP | EMAIL | WEBHOOK
  recipientUserId: text("recipient_user_id").references(() => users.id),
  recipientContact: text("recipient_contact"),
  eventType: text("event_type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  status: text("status").notNull().default("SENT"),
  // SENT | QUEUED | READ | FAILED
  providerResponse: text("provider_response"),
  createdAt: text("created_at").notNull(),
});

export const deletionRequests = sqliteTable("deletion_requests", {
  id: text("id").primaryKey(), // DEL-001
  entityType: text("entity_type").notNull(), // LEAD | JOB | USER
  entityId: text("entity_id").notNull(),
  entityLabel: text("entity_label").notNull(),
  requestedById: text("requested_by_id")
    .notNull()
    .references(() => users.id),
  targetRole: text("target_role").notNull().default("OWNER"),
  // OWNER | MANAGER_OR_OWNER
  reason: text("reason").notNull(),
  status: text("status").notNull().default("PENDING"),
  // PENDING | APPROVED | REJECTED
  reviewedById: text("reviewed_by_id").references(() => users.id),
  reviewedAt: text("reviewed_at"),
  createdAt: text("created_at").notNull(),
});

export const integrationSettings = sqliteTable("integration_settings", {
  id: text("id").primaryKey(), // DEFAULT
  messagingProvider: text("messaging_provider").notNull().default("NONE"),
  // NONE | TWILIO | WHATSAPP_CLOUD | WEBHOOK
  messagingFrom: text("messaging_from"), // Twilio phone or Meta Phone Number ID
  messagingWebhookUrl: text("messaging_webhook_url"),
  notifyCustomerBooking: integer("notify_customer_booking", { mode: "boolean" })
    .notNull()
    .default(true),
  notifyCleanerDispatch: integer("notify_cleaner_dispatch", { mode: "boolean" })
    .notNull()
    .default(true),
  paymentProvider: text("payment_provider").notNull().default("STRIPE"),
  // STRIPE | NONE
  paymentProviderApproved: integer("payment_provider_approved", {
    mode: "boolean",
  })
    .notNull()
    .default(true),
  paymentLinkBaseUrl: text("payment_link_base_url"),
  payIdIdentifier: text("pay_id_identifier"),
  gscRefreshToken: text("gsc_refresh_token"),
  gscSiteUrl: text("gsc_site_url"),
  updatedById: text("updated_by_id").references(() => users.id),
  updatedAt: text("updated_at").notNull(),
});

export const paymentLinks = sqliteTable("payment_links", {
  id: text("id").primaryKey(), // PLK-001
  leadId: text("lead_id").references(() => leads.id, { onDelete: "cascade" }),
  jobId: text("job_id").references(() => jobs.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(), // DEPOSIT | BALANCE
  provider: text("provider").notNull(),
  amount: real("amount").notNull(),
  url: text("url").notNull(),
  providerTransactionId: text("provider_transaction_id"),
  status: text("status").notNull().default("PENDING"), // PENDING | PAID | EXPIRED
  createdById: text("created_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  paidAt: text("paid_at"),
});

export const jobPhotos = sqliteTable("job_photos", {
  id: text("id").primaryKey(), // PHO-0001
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  phase: text("phase").notNull(), // BEFORE | AFTER
  r2Key: text("r2_key").notNull().unique(),
  contentType: text("content_type").notNull(),
  caption: text("caption"),
  uploadedById: text("uploaded_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(), // AUD-001
  actorId: text("actor_id")
    .notNull()
    .references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  details: text("details").notNull(),
  createdAt: text("created_at").notNull(),
});

export const webSeoTasks = sqliteTable("web_seo_tasks", {
  id: text("id").primaryKey(), // WEB-001
  title: text("title").notNull(),
  category: text("category").notNull().default("WEBSITE"), // WEBSITE | SEO | BOTH
  priority: text("priority").notNull().default("MEDIUM"), // LOW | MEDIUM | HIGH | URGENT
  status: text("status").notNull().default("TODO"), // TODO | IN_PROGRESS | REVIEW | COMPLETED
  pageUrl: text("page_url"),
  description: text("description").notNull(),
  dueDate: text("due_date"),
  assignedToId: text("assigned_to_id").references(() => users.id),
  createdById: text("created_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const webSeoComments = sqliteTable("web_seo_comments", {
  id: text("id").primaryKey(), // WCM-0001
  taskId: text("task_id")
    .notNull()
    .references(() => webSeoTasks.id, { onDelete: "cascade" }),
  authorId: text("author_id")
    .notNull()
    .references(() => users.id),
  comment: text("comment").notNull(),
  createdAt: text("created_at").notNull(),
});

export const webSeoAttachments = sqliteTable("web_seo_attachments", {
  id: text("id").primaryKey(), // WAT-0001
  taskId: text("task_id")
    .notNull()
    .references(() => webSeoTasks.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  r2Key: text("r2_key").notNull().unique(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  uploadedById: text("uploaded_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const contracts = sqliteTable("contracts", {
  id: text("id").primaryKey(), // CTR-001
  token: text("token").notNull().unique(), // secure public link token
  templateType: text("template_type").notNull().default("STANDARD"), // STANDARD | COMPREHENSIVE
  recipientName: text("recipient_name").notNull(),
  recipientEmail: text("recipient_email").notNull(),
  roleTitle: text("role_title").notNull().default("Cleaner"),
  payType: text("pay_type").notNull().default("PERCENTAGE"), // PERCENTAGE | FIXED
  payRate: real("pay_rate").notNull().default(0),
  startDate: text("start_date"),
  status: text("status").notNull().default("PENDING"), // PENDING | SIGNED | IMPORTED
  sentById: text("sent_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  lastSentAt: text("last_sent_at").notNull(),
  formData: text("form_data"), // JSON of submitted contractor details
  signatureType: text("signature_type"), // DRAWN | TYPED
  signatureData: text("signature_data"), // PNG data URL or typed name
  signedAt: text("signed_at"),
  signerIp: text("signer_ip"),
  signerUserAgent: text("signer_user_agent"),
  importedUserId: text("imported_user_id").references(() => users.id),
  importedAt: text("imported_at"),
});

export const voicemails = sqliteTable("voicemails", {
  id: text("id").primaryKey(), // VM-XXXXXXXX
  leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
  source: text("source").notNull().default("UPLOAD"), // UPLOAD | TECHOM_RECORDING
  techomCallUuid: text("techom_call_uuid"),
  callerName: text("caller_name").notNull(),
  callerPhone: text("caller_phone").notNull(),
  r2Key: text("r2_key").notNull(),
  contentType: text("content_type").notNull().default("audio/mpeg"),
  sizeBytes: integer("size_bytes").notNull().default(0),
  durationSeconds: integer("duration_seconds"),
  notes: text("notes"),
  uploadedById: text("uploaded_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

export const subscriptions = sqliteTable("subscriptions", {
  id: text("id").primaryKey(), // SUB-YYMM-XXXXXX
  name: text("name").notNull(), // e.g. Cloudflare Workers, Techom Phone, Titan Email
  provider: text("provider"), // Vendor / platform
  category: text("category").notNull().default("SOFTWARE"), // DOMAIN | HOSTING | EMAIL | PHONE_SMS | SOFTWARE | INSURANCE | OTHER
  billingCycle: text("billing_cycle").notNull().default("MONTHLY"), // MONTHLY | QUARTERLY | YEARLY | ONE_TIME
  costAmount: real("cost_amount").notNull().default(0),
  startDate: text("start_date"), // YYYY-MM-DD
  endDate: text("end_date").notNull(), // YYYY-MM-DD (shown on Calendar + triggers 1-month alert)
  autoRenew: integer("auto_renew", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("ACTIVE"), // ACTIVE | RENEWED | CANCELLED
  accountEmail: text("account_email"), // Subscription login email / account ID (Admin & Dev only)
  accountPassword: text("account_password"), // Subscription login password (Admin & Dev only, masked in UI)
  notes: text("notes"),
  noticeToken: text("notice_token").notNull().unique(), // One-click "Noticed" button token
  adminRemindedAt: text("admin_reminded_at"), // ISO timestamp when 1-month Admin email was sent
  adminNoticedAt: text("admin_noticed_at"), // ISO timestamp when Admin clicked "Noticed"
  adminNoticedBy: text("admin_noticed_by"), // User name or "Email Link"
  developerEscalatedAt: text("developer_escalated_at"), // ISO timestamp when 5-day Developer escalation email was sent
  createdById: text("created_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const refundRequests = sqliteTable("refund_requests", {
  id: text("id").primaryKey(), // RFD-YYMM-XXXXXX
  paymentId: text("payment_id")
    .notNull()
    .references(() => payments.id, { onDelete: "cascade" }),
  jobId: text("job_id").references(() => jobs.id, { onDelete: "set null" }),
  leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
  amount: real("amount").notNull(),
  originalAmount: real("original_amount").notNull(),
  paymentKind: text("payment_kind").notNull(), // DEPOSIT | BALANCE | ADJUSTMENT
  paymentMethod: text("payment_method").notNull(), // ONLINE | CASH_TO_CLEANER | CASH_TO_COMPANY
  reason: text("reason").notNull(),
  status: text("status").notNull().default("PENDING"), // PENDING | APPROVED | REJECTED
  requestedById: text("requested_by_id")
    .notNull()
    .references(() => users.id),
  requestedAt: text("requested_at").notNull(),
  reviewedById: text("reviewed_by_id").references(() => users.id),
  reviewedAt: text("reviewed_at"),
  reviewNotes: text("review_notes"),
  refundPaymentId: text("refund_payment_id"),
  providerRefundId: text("provider_refund_id"),
});

export const jobExtraServices = sqliteTable("job_extra_services", {
  id: text("id").primaryKey(), // EXT-YYMM-XXXXXX
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  serviceName: text("service_name").notNull(),
  qty: integer("qty").notNull().default(1),
  unitPriceExGst: real("unit_price_ex_gst"), // null when awaiting Sales/Admin price
  totalInclGst: real("total_incl_gst"), // null when awaiting Sales/Admin price
  status: text("status").notNull().default("PENDING_PRICE"), // AUTO_PRICED | PENDING_PRICE | PRICED_BY_STAFF
  notes: text("notes"),
  requestedByUserId: text("requested_by_user_id")
    .notNull()
    .references(() => users.id),
  requestedByName: text("requested_by_name").notNull(),
  pricedByUserId: text("priced_by_user_id").references(() => users.id),
  pricedAt: text("priced_at"),
  createdAt: text("created_at").notNull(),
});

export const jobReviews = sqliteTable("job_reviews", {
  id: text("id").primaryKey(), // REV-YYMM-XXXXXX
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
  token: text("token").notNull().unique(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email"),
  customerPhone: text("customer_phone"),
  serviceType: text("service_type").notNull(),
  rating: integer("rating"), // 1..5 once submitted
  comment: text("comment"),
  status: text("status").notNull().default("PENDING_CUSTOMER"), // PENDING_CUSTOMER | SUBMITTED | APPROVED | DECLINED
  submittedAt: text("submitted_at"),
  reviewedById: text("reviewed_by_id").references(() => users.id),
  reviewedAt: text("reviewed_at"),
  googleLinkSentAt: text("google_link_sent_at"),
  createdAt: text("created_at").notNull(),
});

// Australian Tax Invoices Registry (Deposit & Final Invoices under Billing & Legal -> Invoices)
export const crmInvoices = sqliteTable("crm_invoices", {
  id: text("id").primaryKey(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  // DEPOSIT | FINAL
  invoiceType: text("invoice_type").notNull(),
  // DRAFT | ISSUED | PAID | VOID
  status: text("status").notNull().default("ISSUED"),
  isTest: integer("is_test", { mode: "boolean" }).notNull().default(false),
  leadId: text("lead_id"),
  jobId: text("job_id"),
  paymentId: text("payment_id"),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email"),
  customerPhone: text("customer_phone"),
  serviceAddress: text("service_address").notNull(),
  serviceType: text("service_type").notNull(),
  preferredDate: text("preferred_date"),
  // JSON array of { description, qty, rateExGst, note? }
  lineItemsJson: text("line_items_json").notNull().default("[]"),
  subtotalExGst: real("subtotal_ex_gst").notNull().default(0),
  gstAmount: real("gst_amount").notNull().default(0),
  totalIncGst: real("total_inc_gst").notNull().default(0),
  amountPaid: real("amount_paid").notNull().default(0),
  balanceDue: real("balance_due").notNull().default(0),
  paymentMethod: text("payment_method"),
  paidAt: text("paid_at"),
  dueDate: text("due_date"),
  notes: text("notes"),
  lastSentAt: text("last_sent_at"),
  lastSentTo: text("last_sent_to"),
  createdById: text("created_by_id"),
  updatedById: text("updated_by_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
