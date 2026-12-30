export type GroupId =
  | "DEVELOPER"
  | "OWNER"
  | "MANAGER"
  | "SALES_REP"
  | "CLEANER"
  | "DESIGN";

export const ALL_PERMISSIONS = [
  "leads:read",
  "leads:write",
  "deposit:submit",
  "deposit:verify",
  "deposit:exception",
  "jobs:read",
  "jobs:manage",
  "jobs:request_dispatch",
  "jobs:dispatch",
  "cleaners:read",
  "cleaners:manage",
  "cleaners:edit_profile",
  "cleaners:edit_rate",
  "cleaner:portal",
  "finance:view",
  "finance:records",
  "finance:record",
  "finance:reconcile",
  "finance:adjust",
  "payments:refund_request",
  "payments:refund_approve",
  "dashboard:management",
  "dashboard:sales",
  "dashboard:designer",
  "analytics:view",
  "calendar:view",
  "commissions:manage",
  "admin:manage",
  "audit:read",
  "records:delete",
  "leads:bulk_delete",
  "delete:request_all",
  "delete:request_lead",
  "users:reset_password",
  "websites_seo:manage",
  "subscriptions:manage",
  "contracts:manage",
  "contracts:comprehensive",
  "contracts:remote_nepal",
  "staff_mail:send",
  "photos:manage",
  "invoices:manage",
  "quotes:send",
  "ringotel:access",
  "ringotel:call",
  "ringotel:sms",
  "ringotel:call_alerts",
  "calls:lead_match",
  "seo:hub",
  "seo:search_console",
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const DEFAULT_GROUP_PERMISSIONS: Record<GroupId, Permission[]> = {
  DEVELOPER: [...ALL_PERMISSIONS],
  OWNER: ALL_PERMISSIONS.filter((p) => p !== "leads:bulk_delete"),
  MANAGER: [
    "leads:read",
    "leads:write",
    "deposit:submit",
    "deposit:verify",
    "deposit:exception",
    "jobs:read",
    "jobs:manage",
    "jobs:request_dispatch",
    "jobs:dispatch",
    "cleaners:read",
    "cleaners:manage",
    "finance:view",
    "finance:records",
    "finance:record",
    "finance:reconcile",
    "finance:adjust",
    "payments:refund_request",
    "dashboard:management",
    "calendar:view",
    "commissions:manage",
    "audit:read",
    "delete:request_all",
    "delete:request_lead",
    "users:reset_password",
    "websites_seo:manage",
    "contracts:manage",
    "contracts:comprehensive",
    "photos:manage",
    "invoices:manage",
    "quotes:send",
  ],
  SALES_REP: [
    "leads:read",
    "leads:write",
    "deposit:submit",
    "jobs:read",
    "jobs:request_dispatch",
    "cleaners:read",
    "cleaners:edit_profile",
    "delete:request_lead",
    "dashboard:sales",
    "calendar:view",
    "contracts:manage",
    "contracts:comprehensive",
    "invoices:manage",
    "quotes:send",
    "payments:refund_request",
    "ringotel:access",
    "ringotel:call",
    "ringotel:sms",
    "ringotel:call_alerts",
    "calls:lead_match",
  ],
  CLEANER: ["cleaner:portal", "calendar:view"],
  DESIGN: [
    "dashboard:designer",
    "calendar:view",
    "websites_seo:manage",
    "seo:hub",
    "seo:search_console",
  ],
};

export type UserShift = "AM" | "PM" | "ANY";

export interface AuthUser {
  id: string;
  staffCode: string | null;
  username: string | null;
  email: string;
  name: string;
  shift: UserShift;
  mustChangePassword: boolean;
  commissionRate: number;
  groups: GroupId[];
  permissions: Permission[];
}

export function hasPermission(
  user: Pick<AuthUser, "permissions"> | Permission[] | null | undefined,
  permission: Permission
): boolean {
  if (!user) return false;
  const perms = Array.isArray(user) ? user : user.permissions;
  return perms.includes(permission);
}

export const ROLE_PERMANENT_DASHBOARD: Record<
  GroupId,
  { path: string; label: string; permission: Permission }
> = {
  DEVELOPER: {
    path: "/dashboard",
    label: "Management Dashboard",
    permission: "dashboard:management",
  },
  OWNER: {
    path: "/dashboard",
    label: "Management Dashboard",
    permission: "dashboard:management",
  },
  MANAGER: {
    path: "/dashboard",
    label: "Management Dashboard",
    permission: "dashboard:management",
  },
  SALES_REP: {
    path: "/sales",
    label: "Sales Dashboard",
    permission: "dashboard:sales",
  },
  DESIGN: {
    path: "/designer",
    label: "Designer Dashboard",
    permission: "dashboard:designer",
  },
  CLEANER: {
    path: "/cleaner",
    label: "Cleaner Job Portal",
    permission: "cleaner:portal",
  },
};

export function getContractTemplatePermission(
  templateType?: string | null
): Permission {
  const v = String(templateType || "").trim().toUpperCase();
  if (v === "REMOTE_NEPAL" || v === "ROLE_AGREEMENT") {
    return "contracts:remote_nepal";
  }
  return "contracts:comprehensive";
}

export const PERMISSION_SECTIONS: {
  title: string;
  items: { key: Permission; label: string }[];
}[] = [
  {
    title: "Dashboards & Analytics",
    items: [
      { key: "dashboard:management", label: "Management Dashboard" },
      { key: "dashboard:sales", label: "Sales Dashboard" },
      { key: "dashboard:designer", label: "Designer Dashboard" },
      { key: "analytics:view", label: "Analytics & Reports" },
      { key: "calendar:view", label: "Calendar & Schedule View" },
    ],
  },
  {
    title: "Operations (Leads, Jobs, Design & Mail)",
    items: [
      { key: "leads:read", label: "View Leads" },
      { key: "leads:write", label: "Create & Edit Leads" },
      { key: "quotes:send", label: "Send Quote PDFs" },
      { key: "deposit:submit", label: "Submit Advance Deposit" },
      { key: "deposit:verify", label: "Verify Deposit & Book Job" },
      { key: "deposit:exception", label: "Approve Deposit Exceptions" },
      { key: "jobs:read", label: "View Jobs" },
      { key: "jobs:manage", label: "Manage Job Stages & Notes" },
      { key: "jobs:request_dispatch", label: "Request Cleaner Dispatch" },
      { key: "jobs:dispatch", label: "Send Cleaner Job Offers" },
      { key: "websites_seo:manage", label: "Design & Web Tasks" },
      { key: "subscriptions:manage", label: "Operations → Subscriptions (Renewal Alerts)" },
      { key: "staff_mail:send", label: "Staff Mail Broadcasts" },
    ],
  },
  {
    title: "Ringotel Phone, SMS & Call Alerts (Sales, Owner & Developer)",
    items: [
      { key: "ringotel:access", label: "Ringotel Credentials & Techom Portal Access" },
      { key: "ringotel:call", label: "Ringotel Click-to-Call & Call Logging" },
      { key: "ringotel:sms", label: "Ringotel SMS Composer & SMS Logging" },
      { key: "ringotel:call_alerts", label: "Operations → Calls & Techom AI Call Alerts" },
      { key: "calls:lead_match", label: "Show Matched Lead Details on Calls" },
    ],
  },
  {
    title: "Billing & Legal (Finance, Invoices, Records, Payouts & Contracts)",
    items: [
      { key: "finance:view", label: "Finance, Square/Cash Ledger & Reconciliation" },
      { key: "finance:records", label: "Payment Records, Square/Cash Totals & CSV Export" },
      { key: "finance:record", label: "Record Payments" },
      { key: "finance:reconcile", label: "Confirm Hand Cash Received from Cleaners" },
      { key: "finance:adjust", label: "Record Payment Adjustments" },
      { key: "payments:refund_request", label: "View & Request Payment Refunds (Sales/Manager)" },
      { key: "payments:refund_approve", label: "Approve & Process Payment Refunds (Admin/Dev)" },
      { key: "invoices:manage", label: "Billing & Legal → Invoices (Sales: View & Download; Admin/Dev: Full Control)" },
      { key: "commissions:manage", label: "Sales Payouts & Commissions" },
      { key: "contracts:manage", label: "Access Contracts Tab" },
      {
        key: "contracts:comprehensive",
        label: "Cleaner Agreement (Full Legal NSW)",
      },
      {
        key: "contracts:remote_nepal",
        label: "Remote Staff & Role Agreement (Admin/Dev)",
      },
      { key: "audit:read", label: "Audit Log" },
    ],
  },
  {
    title: "SEO Studio & Search Console",
    items: [
      { key: "seo:hub", label: "SEO Studio, Auditor & Gemini AI" },
      { key: "seo:search_console", label: "Google Search Console Data" },
    ],
  },
  {
    title: "Cleaners & R2 Photos",
    items: [
      { key: "cleaners:read", label: "View Cleaners Directory" },
      { key: "cleaners:manage", label: "Manage Cleaners" },
      {
        key: "cleaners:edit_profile",
        label: "Edit Cleaner Details (Availability, ABN, Contact, Experience & Notes)",
      },
      { key: "cleaners:edit_rate", label: "Edit Cleaner Rate & Split" },
      { key: "cleaner:portal", label: "Cleaner Portal" },
      { key: "photos:manage", label: "Download & Delete R2 Photos" },
    ],
  },
  {
    title: "Permissions & Approvals",
    items: [
      { key: "admin:manage", label: "Settings & Staff Management" },
      { key: "users:reset_password", label: "Reset Staff Passwords" },
      { key: "records:delete", label: "Direct Delete Records" },
      { key: "leads:bulk_delete", label: "Bulk Select & Delete Leads (Developer)" },
      { key: "delete:request_all", label: "Request Deletion (All)" },
      { key: "delete:request_lead", label: "Request Deletion (Leads)" },
    ],
  },
];
