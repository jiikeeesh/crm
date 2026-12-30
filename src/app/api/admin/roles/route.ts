import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { groupPermissions, groups, userGroups } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ALL_PERMISSIONS } from "@/lib/rbac";
import { invalidatePermissionsCache } from "@/lib/cache";

const PROTECTED_SYSTEM_ROLES = new Set([
  "DEVELOPER",
  "OWNER",
  "MANAGER",
  "SALES_REP",
  "CLEANER",
  "DESIGN",
]);

const VALID_PERMS = new Set<string>(ALL_PERMISSIONS);

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!actor.groups.includes("DEVELOPER")) {
    return NextResponse.json(
      { error: "Forbidden: only Developer can modify roles and permissions." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      action?:
        | "SET_PERMISSIONS"
        | "ADD_PERMISSION"
        | "REMOVE_PERMISSION"
        | "ADD_ALL_PERMISSIONS"
        | "CLEAR_PERMISSIONS"
        | "CREATE_ROLE"
        | "DELETE_ROLE";
      groupId?: string;
      permission?: string;
      name?: string;
      description?: string;
      permissions?: string[];
    };

    const action = body.action;
    const db = await getDb();
    // Invalidate 60s RBAC permission cache on any role/permission mutation
    invalidatePermissionsCache();

    if (action === "SET_PERMISSIONS") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      if (!groupId) {
        return NextResponse.json(
          { error: "Role ID is required." },
          { status: 400 }
        );
      }
      const nextPerms = Array.from(
        new Set(
          (Array.isArray(body.permissions) ? body.permissions : [])
            .map((p) => String(p || "").trim())
            .filter((p) => VALID_PERMS.has(p))
        )
      );
      if (groupId === "DEVELOPER" && !nextPerms.includes("admin:manage")) {
        nextPerms.push("admin:manage");
      }

      await db
        .delete(groupPermissions)
        .where(eq(groupPermissions.groupId, groupId));

      for (const perm of nextPerms) {
        await db
          .insert(groupPermissions)
          .values({ groupId, permission: perm })
          .onConflictDoNothing();
      }
      return NextResponse.json({ ok: true, count: nextPerms.length });
    }

    if (action === "ADD_PERMISSION") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      const permission = String(body.permission || "").trim();
      if (!groupId || !VALID_PERMS.has(permission)) {
        return NextResponse.json(
          { error: "Valid role and permission are required." },
          { status: 400 }
        );
      }
      await db
        .insert(groupPermissions)
        .values({ groupId, permission })
        .onConflictDoNothing();
      return NextResponse.json({ ok: true });
    }

    if (action === "REMOVE_PERMISSION") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      const permission = String(body.permission || "").trim();
      if (!groupId || !permission) {
        return NextResponse.json(
          { error: "Valid role and permission are required." },
          { status: 400 }
        );
      }
      if (groupId === "DEVELOPER" && permission === "admin:manage") {
        return NextResponse.json(
          {
            error:
              "Cannot remove admin:manage from DEVELOPER (prevents locking yourself out).",
          },
          { status: 400 }
        );
      }
      await db
        .delete(groupPermissions)
        .where(
          and(
            eq(groupPermissions.groupId, groupId),
            eq(groupPermissions.permission, permission)
          )
        );
      return NextResponse.json({ ok: true });
    }

    if (action === "ADD_ALL_PERMISSIONS") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      if (!groupId) {
        return NextResponse.json({ error: "Role ID required." }, { status: 400 });
      }
      for (const perm of ALL_PERMISSIONS) {
        await db
          .insert(groupPermissions)
          .values({ groupId, permission: perm })
          .onConflictDoNothing();
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "CLEAR_PERMISSIONS") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      if (!groupId) {
        return NextResponse.json({ error: "Role ID required." }, { status: 400 });
      }
      if (groupId === "DEVELOPER") {
        return NextResponse.json(
          { error: "Cannot clear all permissions from DEVELOPER." },
          { status: 400 }
        );
      }
      await db
        .delete(groupPermissions)
        .where(eq(groupPermissions.groupId, groupId));
      return NextResponse.json({ ok: true });
    }

    if (action === "CREATE_ROLE") {
      const rawId = String(body.groupId || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, "_");
      const name = String(body.name || "").trim();
      const description =
        String(body.description || "").trim() || "Custom role";
      const perms = Array.isArray(body.permissions)
        ? body.permissions.filter((p) => VALID_PERMS.has(p))
        : [];

      if (!rawId || rawId.length < 2 || !name) {
        return NextResponse.json(
          { error: "Role ID (e.g. SUPERVISOR) and Display Name are required." },
          { status: 400 }
        );
      }

      const existing = (
        await db.select().from(groups).where(eq(groups.id, rawId)).limit(1)
      )[0];
      if (existing) {
        return NextResponse.json(
          { error: `Role "${rawId}" already exists.` },
          { status: 409 }
        );
      }

      await db.insert(groups).values({
        id: rawId,
        name,
        description,
        createdAt: new Date().toISOString(),
      });

      for (const perm of perms) {
        await db
          .insert(groupPermissions)
          .values({ groupId: rawId, permission: perm })
          .onConflictDoNothing();
      }

      return NextResponse.json({ ok: true, id: rawId });
    }

    if (action === "DELETE_ROLE") {
      const groupId = String(body.groupId || "").trim().toUpperCase();
      if (!groupId) {
        return NextResponse.json({ error: "Role ID required." }, { status: 400 });
      }
      if (PROTECTED_SYSTEM_ROLES.has(groupId)) {
        return NextResponse.json(
          {
            error: `Core system role "${groupId}" cannot be deleted (you can still add or remove its permissions).`,
          },
          { status: 400 }
        );
      }
      await db
        .delete(groupPermissions)
        .where(eq(groupPermissions.groupId, groupId));
      await db.delete(userGroups).where(eq(userGroups.groupId, groupId));
      await db.delete(groups).where(eq(groups.id, groupId));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not update roles & permissions.",
      },
      { status: 500 }
    );
  }
}
