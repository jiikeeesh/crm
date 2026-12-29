import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { groupPermissions, userGroups, users } from "@/db/schema";
import {
  hasPermission,
  type AuthUser,
  type GroupId,
  type Permission,
} from "./rbac";

export const SESSION_COOKIE_NAME = "crm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

async function getAuthSecret(): Promise<string> {
  const fromProcess = (process.env.AUTH_SECRET || "").trim();
  if (fromProcess) return fromProcess;
  try {
    const { env } = await getCloudflareContext({ async: true });
    const cfEnv = env as unknown as Record<string, unknown>;
    const fromCf =
      typeof cfEnv?.AUTH_SECRET === "string" ? cfEnv.AUTH_SECRET.trim() : "";
    if (fromCf) return fromCf;
  } catch {
    // Outside Cloudflare context (e.g. local next dev)
  }
  return "sk-crm-local-dev-secret-change-in-production-2026";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100_000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return `${toBase64Url(salt)}.${toBase64Url(new Uint8Array(bits))}`;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(".");
  if (parts.length !== 2) return false;
  try {
    const salt = fromBase64Url(parts[0]);
    const expectedBytes = fromBase64Url(parts[1]);
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: salt.buffer as ArrayBuffer,
        iterations: 100_000,
        hash: "SHA-256",
      },
      keyMaterial,
      256
    );
    return timingSafeEqual(new Uint8Array(bits), expectedBytes);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  groups: GroupId[];
  mustChangePassword?: boolean;
  exp: number;
}

async function getHmacKey(): Promise<CryptoKey> {
  const secret = await getAuthSecret();
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(
  payload: Omit<SessionPayload, "exp">
): Promise<string> {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = toBase64Url(
    new TextEncoder().encode(JSON.stringify(fullPayload))
  );
  const key = await getHmacKey();
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encoded)
  );
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sigStr] = parts;
  try {
    const key = await getHmacKey();
    const sigBytes = fromBase64Url(sigStr);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      new TextEncoder().encode(encoded)
    );
    if (!valid) return null;
    const json = new TextDecoder().decode(fromBase64Url(encoded));
    const payload = JSON.parse(json) as SessionPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  if (!session) return null;

  const db = await getDb();
  const [userRows, ugRows, gpRows] = await Promise.all([
    db.select().from(users).where(eq(users.id, session.userId)).limit(1),
    db
      .select({ groupId: userGroups.groupId })
      .from(userGroups)
      .where(eq(userGroups.userId, session.userId)),
    db
      .select({ permission: groupPermissions.permission })
      .from(groupPermissions)
      .innerJoin(
        userGroups,
        eq(groupPermissions.groupId, userGroups.groupId)
      )
      .where(eq(userGroups.userId, session.userId)),
  ]);

  const user = userRows[0];
  if (!user || !user.isActive) return null;

  const groupIds = ugRows.map((r) => r.groupId as GroupId);
  const perms = Array.from(
    new Set(gpRows.map((r) => r.permission as Permission))
  );

  return {
    id: user.id,
    staffCode: user.staffCode,
    username: user.username,
    email: user.email,
    name: user.name,
    shift: user.shift === "AM" || user.shift === "PM" ? user.shift : "ANY",
    mustChangePassword: Boolean(user.mustChangePassword),
    commissionRate: user.commissionRate,
    groups: groupIds,
    permissions: perms,
  };
});

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function requirePermission(
  permission: Permission
): Promise<AuthUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) {
    throw new Error(`Forbidden: missing permission "${permission}"`);
  }
  return user;
}

export async function requirePagePermission(
  permission: Permission
): Promise<AuthUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) {
    redirect("/leads?error=unauthorized");
  }
  return user;
}
