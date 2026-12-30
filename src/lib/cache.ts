import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import {
  groupPermissions,
  integrationSettings,
  serviceTypes,
} from "@/db/schema";
import type { GroupId, Permission } from "@/lib/rbac";
import {
  invalidateSquareModeCache,
  syncSquareModeFromDb,
} from "@/lib/square-mode";

const CACHE_TTL_MS = 60_000; // 60 seconds per Cloudflare Worker isolate

interface TimedEntry<T> {
  value: T;
  expiresAt: number;
}

let integrationCache: TimedEntry<
  typeof integrationSettings.$inferSelect | null
> | null = null;
let serviceTypesCache: TimedEntry<(typeof serviceTypes.$inferSelect)[]> | null =
  null;
let allGroupPermsCache: TimedEntry<Map<string, Permission[]>> | null = null;

/**
 * Cached lookup (60s TTL) for `integration_settings` (row ID = "DEFAULT").
 * Safe to cache because integration toggles only change rarely in Admin -> Integrations.
 */
export async function getCachedIntegrationSettings(
  db: Database
): Promise<typeof integrationSettings.$inferSelect | null> {
  await syncSquareModeFromDb(db);
  const now = Date.now();
  if (integrationCache && integrationCache.expiresAt > now) {
    return integrationCache.value;
  }
  const rows = await db
    .select()
    .from(integrationSettings)
    .where(eq(integrationSettings.id, "DEFAULT"))
    .limit(1);
  const value = rows[0] ?? null;
  integrationCache = { value, expiresAt: now + CACHE_TTL_MS };
  return value;
}

export function invalidateIntegrationSettingsCache(): void {
  integrationCache = null;
  invalidateSquareModeCache();
}

/**
 * Cached lookup (60s TTL) for `service_types`.
 */
export async function getCachedServiceTypes(
  db: Database
): Promise<(typeof serviceTypes.$inferSelect)[]> {
  const now = Date.now();
  if (serviceTypesCache && serviceTypesCache.expiresAt > now) {
    return serviceTypesCache.value;
  }
  const rows = await db.select().from(serviceTypes);
  serviceTypesCache = { value: rows, expiresAt: now + CACHE_TTL_MS };
  return rows;
}

export function invalidateServiceTypesCache(): void {
  serviceTypesCache = null;
}

/**
 * Cached lookup (60s TTL) for RBAC `group_permissions`.
 * Eliminates the `group_permissions` JOIN query from every authenticated page load and API call.
 */
export async function getCachedPermissionsForGroups(
  db: Database,
  groupIds: GroupId[]
): Promise<Permission[]> {
  if (groupIds.length === 0) return [];
  const now = Date.now();
  let map =
    allGroupPermsCache && allGroupPermsCache.expiresAt > now
      ? allGroupPermsCache.value
      : null;

  if (!map) {
    const rows = await db
      .select({
        groupId: groupPermissions.groupId,
        permission: groupPermissions.permission,
      })
      .from(groupPermissions);
    map = new Map<string, Permission[]>();
    for (const r of rows) {
      const list = map.get(r.groupId) || [];
      list.push(r.permission as Permission);
      map.set(r.groupId, list);
    }
    allGroupPermsCache = { value: map, expiresAt: now + CACHE_TTL_MS };
  }

  const combined = new Set<Permission>();
  for (const gid of groupIds) {
    const perms = map.get(gid);
    if (perms) {
      for (const p of perms) combined.add(p);
    }
  }
  return Array.from(combined);
}

export function invalidatePermissionsCache(): void {
  allGroupPermsCache = null;
}
