"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { userGroups, users } from "@/db/schema";
import {
  createSessionToken,
  hashPassword,
  requireUser,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import type { GroupId } from "@/lib/rbac";

export async function loginAction(
  _prevState: { error?: string } | undefined,
  formData: FormData
): Promise<{ error?: string }> {
  const rawIdentifier = String(
    formData.get("identifier") || formData.get("email") || ""
  ).trim();
  const identifierLower = rawIdentifier.toLowerCase();
  const identifierUpper = rawIdentifier.toUpperCase();
  const password = String(formData.get("password") || "");
  const nextPath = String(formData.get("next") || "").trim();

  if (!rawIdentifier || !password) {
    return { error: "Email, username, or unique code and password are required." };
  }

  let user: typeof users.$inferSelect | undefined;
  let groupIds: GroupId[] = [];
  let token = "";
  let mustChangePassword = false;

  try {
    const db = await getDb();

    const userRows = await db
      .select()
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${identifierLower}`,
          sql`lower(${users.username}) = ${identifierLower}`,
          sql`upper(${users.staffCode}) = ${identifierUpper}`,
          sql`upper(${users.id}) = ${identifierUpper}`
        )
      )
      .limit(1);

    user = userRows[0];
    if (!user || !user.isActive) {
      return { error: "Invalid email / username / unique code or password." };
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return { error: "Invalid email / username / unique code or password." };
    }

    const ugRows = await db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(eq(userGroups.userId, user.id));

    groupIds = ugRows.map((r) => r.groupId as GroupId);
    mustChangePassword = Boolean(user.mustChangePassword);
    token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      groups: groupIds,
      mustChangePassword,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes("7500") ||
      msg.toLowerCase().includes("daily row read limit") ||
      msg.toLowerCase().includes("exceeded")
    ) {
      return {
        error:
          "Database daily free-tier read limit reached on Cloudflare D1. Upgrade to Workers Paid ($5/mo) in Cloudflare Dashboard or wait for the 00:00 UTC reset.",
      };
    }
    return {
      error: "Unable to sign in right now due to a database error. Please try again shortly.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  if (mustChangePassword) {
    redirect("/change-password");
  }

  const defaultTarget =
    groupIds.includes("DEVELOPER") ||
    groupIds.includes("OWNER") ||
    groupIds.includes("MANAGER")
      ? "/dashboard"
      : groupIds.includes("SALES_REP")
        ? "/sales"
        : groupIds.includes("DESIGN")
          ? "/designer"
          : "/cleaner";

  const isSafeInternalPath =
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//") &&
    !nextPath.includes("\\") &&
    !nextPath.startsWith("/login");

  const target = isSafeInternalPath ? nextPath : defaultTarget;

  redirect(target);
}

export async function changeOwnPasswordAction(
  _prevState: { error?: string } | undefined,
  formData: FormData
): Promise<{ error?: string }> {
  const actor = await requireUser();
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (newPassword.length < 8) {
    return { error: "New password must be at least 8 characters long." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const db = await getDb();
  const existing = (
    await db.select().from(users).where(eq(users.id, actor.id)).limit(1)
  )[0];
  if (!existing) {
    return { error: "Account not found." };
  }

  const sameAsTemp = await verifyPassword(newPassword, existing.passwordHash);
  if (sameAsTemp) {
    return {
      error:
        "Your new password must be different from your temporary password.",
    };
  }

  const passwordHash = await hashPassword(newPassword);
  await db
    .update(users)
    .set({
      passwordHash,
      mustChangePassword: false,
    })
    .where(eq(users.id, actor.id));

  await logAudit(db, {
    actorId: actor.id,
    action: "USER_PASSWORD_CHANGED",
    entityType: "USER",
    entityId: actor.id,
    details: { firstLoginOrResetCompleted: true },
  });

  // Issue fresh session token with mustChangePassword: false
  const token = await createSessionToken({
    userId: actor.id,
    email: actor.email,
    name: actor.name,
    groups: actor.groups,
    mustChangePassword: false,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  const defaultTarget =
    actor.groups.includes("DEVELOPER") ||
    actor.groups.includes("OWNER") ||
    actor.groups.includes("MANAGER")
      ? "/dashboard"
      : actor.groups.includes("SALES_REP")
        ? "/leads"
        : actor.groups.includes("DESIGN")
          ? "/websites-seo"
          : "/cleaner";

  redirect(defaultTarget);
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/login");
}
