export type GroupId = "OWNER" | "MANAGER" | "SALES_REP" | "CLEANER";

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
  "cleaner:portal",
  "finance:view",
  "finance:record",
  "finance:reconcile",
  "finance:adjust",
  "dashboard:management",
  "commissions:manage",
  "admin:manage",
  "audit:read",
  "records:delete",
  "delete:request_all",
  "delete:request_lead",
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const DEFAULT_GROUP_PERMISSIONS: Record<GroupId, Permission[]> = {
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
  ],
  SALES_REP: [
    "leads:read",
    "leads:write",
    "deposit:submit",
    "jobs:read",
    "jobs:request_dispatch",
    "cleaners:read",
    "delete:request_lead",
  ],
  CLEANER: ["cleaner:portal"],
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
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

export function hasAnyPermission(
  user: Pick<AuthUser, "permissions"> | Permission[] | null | undefined,
  permissions: Permission[]
): boolean {
  return permissions.some((p) => hasPermission(user, p));
}
