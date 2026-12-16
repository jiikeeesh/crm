"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSeeded } from "@/db/seed";
import { userGroups, users } from "@/db/schema";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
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

  const db = await getDb();
  await ensureSeeded(db);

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

  const user = userRows[0];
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

  const groupIds = ugRows.map((r) => r.groupId as GroupId);
  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
    groups: groupIds,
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
    groupIds.includes("OWNER") || groupIds.includes("MANAGER")
      ? "/dashboard"
      : groupIds.includes("SALES_REP")
        ? "/leads"
        : "/cleaner";

  const isSafeInternalPath =
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//") &&
    !nextPath.includes("\\") &&
    !nextPath.startsWith("/login");

  const target = isSafeInternalPath ? nextPath : defaultTarget;

  redirect(target);
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/login");
}
