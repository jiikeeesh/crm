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
  "cleaners:edit_rate",
  "cleaner:portal",
  "finance:view",
  "finance:record",
  "finance:reconcile",
  "finance:adjust",
  "dashboard:management",
  "dashboard:sales",
  "dashboard:designer",
  "analytics:view",
  "commissions:manage",
  "admin:manage",
  "audit:read",
  "records:delete",
  "delete:request_all",
  "delete:request_lead",
  "users:reset_password",
  "websites_seo:manage",
  "contracts:manage",
  "contracts:standard",
  "contracts:comprehensive",
  "contracts:remote_nepal",
  "contracts:role_agreement",
  "staff_mail:send",
  "photos:manage",
  "invoices:manage",
  "quotes:send",
  "ringotel:access",
  "seo:search_console",
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const DEFAULT_GROUP_PERMISSIONS: Record<GroupId, Permission[]> = {
  DEVELOPER: [...ALL_PERMISSIONS],
  OWNER: [...ALL_PERMISSIONS],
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
    "finance:record",
    "finance:reconcile",
    "finance:adjust",
    "dashboard:management",
    "commissions:manage",
    "audit:read",
    "delete:request_all",
    "delete:request_lead",
    "users:reset_password",
    "websites_seo:manage",
    "contracts:manage",
    "contracts:standard",
    "contracts:comprehensive",
    "contracts:remote_nepal",
    "contracts:role_agreement",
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
    "delete:request_lead",
    "dashboard:sales",
    "contracts:manage",
    "contracts:standard",
    "invoices:manage",
    "quotes:send",
    "ringotel:access",
  ],
  CLEANER: ["cleaner:portal"],
  DESIGN: ["dashboard:designer", "websites_seo:manage", "seo:search_console"],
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
  if (v === "COMPREHENSIVE") return "contracts:comprehensive";
  if (v === "REMOTE_NEPAL") return "contracts:remote_nepal";
  if (v === "ROLE_AGREEMENT") return "contracts:role_agreement";
  return "contracts:standard";
}
