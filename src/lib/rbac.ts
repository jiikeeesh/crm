export type GroupId = "OWNER" | "MANAGER" | "SALES_REP";

export const ALL_PERMISSIONS = [
  "leads:read",
  "leads:write",
  "deposit:submit",
  "deposit:verify",
  "deposit:exception",
  "jobs:read",
  "jobs:manage",
  "cleaners:read",
  "cleaners:manage",
  "finance:view",
  "finance:record",
  "finance:reconcile",
  "finance:adjust",
  "dashboard:management",
  "commissions:manage",
  "admin:manage",
  "audit:read",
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
    "cleaners:read",
    "cleaners:manage",
    "finance:view",
    "finance:record",
    "finance:reconcile",
    "finance:adjust",
    "dashboard:management",
    "commissions:manage",
    "audit:read",
  ],
  SALES_REP: [
    "leads:read",
    "leads:write",
    "deposit:submit",
    "jobs:read",
    "cleaners:read",
  ],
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
