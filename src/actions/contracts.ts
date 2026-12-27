"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId, type SequenceKey } from "@/db/ids";
import {
  cleaners,
  contracts,
  notifications,
  userGroups,
  users,
} from "@/db/schema";
import { hashPassword, requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getAppBaseUrl } from "@/lib/app-url";
import {
  formatAuDateTime,
  formatPayStructure,
  getContractTemplate,
  getDefaultRoleScheduleForGroups,
  normalizeContractForm,
  normalizeContractTemplateId,
  validateContractForm,
  validateSignature,
  type ContractFieldErrors,
  type ContractFormValues,
  type RoleScheduleDetails,
} from "@/lib/contract-template";
import { notifyManagersAndOwners, sendNotification } from "@/lib/notifications";
import {
  generateSecureToken,
  generateTemporaryPassword,
} from "@/lib/password";
import {
  buildContractRequestEmail,
  buildContractSignedEmail,
  buildTemporaryPasswordEmail,
} from "@/lib/titan-smtp";
import {
  getContractTemplatePermission,
  hasPermission,
  type GroupId,
} from "@/lib/rbac";
import { isContractLinkExpired } from "@/lib/contract-expiry";

const IMPORTABLE_GROUPS = [
  "CLEANER",
  "SALES_REP",
  "DESIGN",
  "MANAGER",
] as const;
type ImportableGroupId = (typeof IMPORTABLE_GROUPS)[number];

const ROLE_CODE_MAP: Record<ImportableGroupId, SequenceKey> = {
  CLEANER: "CODE_CLEANER",
  SALES_REP: "CODE_SALES",
  DESIGN: "CODE_DESIGN",
  MANAGER: "CODE_MANAGER",
};

interface SendContractState {
  error?: string;
  created?: {
    id: string;
    recipientName: string;
    recipientEmail: string;
    contractUrl: string;
    emailStatus: string;
    emailResponse: string | null;
  };
}

export async function sendContractAction(
  _prevState: SendContractState | undefined,
  formData: FormData
): Promise<SendContractState> {
  const actor = await requirePermission("contracts:manage");
  const db = await getDb();

  const recipientEmail = String(formData.get("recipientEmail") || "")
    .trim()
    .toLowerCase();
  const recipientName = String(formData.get("recipientName") || "").trim();
  const templateType = normalizeContractTemplateId(formData.get("templateType"));
  const templateDef = getContractTemplate(templateType);
  if (!hasPermission(actor, getContractTemplatePermission(templateType))) {
    return {
      error: `Your role does not have permission to send ${templateDef.label}.`,
    };
  }
  const roleTitle =
    String(formData.get("roleTitle") || "Subcontractor Cleaner").trim() ||
    "Subcontractor Cleaner";
  const payTypeRaw = String(formData.get("payType") || "PERCENTAGE").trim();
  const payType = payTypeRaw === "FIXED" ? "FIXED" : "PERCENTAGE";
  const payRateRaw = formData.get("payRate");
  const payRate =
    payRateRaw !== null && String(payRateRaw).trim() !== ""
      ? Number(payRateRaw)
      : 35;
  const startDate = String(formData.get("startDate") || "").trim() || null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    return { error: "A valid recipient email address is required." };
  }
  if (!Number.isFinite(payRate) || payRate < 0) {
    return { error: "Pay rate must be a valid non-negative number." };
  }

  const contractId = await nextRecordId(db, "CONTRACT");
  const token = generateSecureToken(24);
  const now = new Date().toISOString();

  await db.insert(contracts).values({
    id: contractId,
    token,
    templateType,
    recipientName,
    recipientEmail,
    roleTitle,
    payType,
    payRate,
    startDate,
    status: "PENDING",
    sentById: actor.id,
    createdAt: now,
    lastSentAt: now,
  });

  const baseUrl = await getAppBaseUrl();
  const contractUrl = `${baseUrl}/contract/${token}`;

  const emailContent = buildContractRequestEmail({
    name: recipientName,
    contractId,
    contractUrl,
    roleTitle,
    startDate,
    senderName: actor.name,
  });

  const notifId = await sendNotification(db, {
    channel: "EMAIL",
    recipientContact: recipientEmail,
    eventType: "CONTRACT_SENT",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "CONTRACT",
    entityId: contractId,
  });

  const notifRow = (
    await db
      .select({
        status: notifications.status,
        providerResponse: notifications.providerResponse,
      })
      .from(notifications)
      .where(eq(notifications.id, notifId))
      .limit(1)
  )[0];

  await logAudit(db, {
    actorId: actor.id,
    action: "CONTRACT_SENT",
    entityType: "CONTRACT",
    entityId: contractId,
    details: {
      templateType,
      templateLabel: templateDef.label,
      recipientName,
      recipientEmail,
      roleTitle,
      payType,
      payRate,
      startDate,
    },
  });

  // Sync notification to Managers & Owners when a non-developer sends a contract
  if (!actor.groups.includes("DEVELOPER")) {
    await notifyManagersAndOwners(db, {
      eventType: "CONTRACT_SENT",
      title: `Contract Sent: ${contractId}`,
      message: `${actor.name} sent a ${roleTitle} agreement to ${recipientEmail}.`,
      entityType: "CONTRACT",
      entityId: contractId,
      excludeUserId: actor.id,
    });
  }

  revalidatePath("/contracts");
  revalidatePath("/sales");
  revalidatePath("/admin");
  revalidatePath("/notifications");

  return {
    created: {
      id: contractId,
      recipientName,
      recipientEmail,
      contractUrl,
      emailStatus: notifRow?.status || "QUEUED",
      emailResponse: notifRow?.providerResponse || null,
    },
  };
}

export async function resendContractEmailAction(formData: FormData) {
  const actor = await requirePermission("contracts:manage");
  const db = await getDb();

  const contractId = String(formData.get("contractId") || "").trim();
  if (!contractId) throw new Error("Contract ID is required.");

  const existing = (
    await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, contractId))
      .limit(1)
  )[0];

  if (!existing) throw new Error("Contract not found.");
  if (existing.status !== "PENDING" && existing.status !== "INACTIVE") {
    throw new Error("Only pending or inactive contracts can be resent.");
  }

  const baseUrl = await getAppBaseUrl();
  const isReactivating =
    existing.status === "INACTIVE" || isContractLinkExpired(existing);
  const nextToken = isReactivating
    ? generateSecureToken(24)
    : existing.token;
  const contractUrl = `${baseUrl}/contract/${nextToken}`;
  const now = new Date().toISOString();

  await db
    .update(contracts)
    .set({
      token: nextToken,
      status: "PENDING",
      lastSentAt: now,
    })
    .where(eq(contracts.id, existing.id));

  const emailContent = buildContractRequestEmail({
    name: existing.recipientName,
    contractId: existing.id,
    contractUrl,
    roleTitle: existing.roleTitle,
    startDate: existing.startDate,
    senderName: actor.name,
    isReminder: true,
  });

  await sendNotification(db, {
    channel: "EMAIL",
    recipientContact: existing.recipientEmail,
    eventType: "CONTRACT_RESENT",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "CONTRACT",
    entityId: existing.id,
  });

  await logAudit(db, {
    actorId: actor.id,
    action: isReactivating ? "CONTRACT_REACTIVATED_RESENT" : "CONTRACT_RESENT",
    entityType: "CONTRACT",
    entityId: existing.id,
    details: {
      recipientEmail: existing.recipientEmail,
      reactivated: isReactivating,
    },
  });

  revalidatePath(`/contract/${existing.token}`);
  if (nextToken !== existing.token) {
    revalidatePath(`/contract/${nextToken}`);
  }
  revalidatePath("/contracts");
}

interface SubmitContractState {
  ok?: boolean;
  error?: string;
  fieldErrors?: ContractFieldErrors;
  signatureError?: string;
  downloadUrl?: string;
  signedAt?: string;
}

/**
 * PUBLIC action — authenticated strictly by the unguessable 192-bit contract token.
 * Locks the contract permanently on submission so it cannot be edited again.
 */
export async function submitPublicContractAction(
  _prevState: SubmitContractState | undefined,
  formData: FormData
): Promise<SubmitContractState> {
  const token = String(formData.get("token") || "").trim();
  if (!token || token.length < 16) {
    return { error: "Invalid contract link." };
  }

  const db = await getDb();
  const existing = (
    await db
      .select()
      .from(contracts)
      .where(eq(contracts.token, token))
      .limit(1)
  )[0];

  if (!existing) {
    return { error: "This contract link is invalid or has expired." };
  }
  if (isContractLinkExpired(existing)) {
    if (existing.status === "PENDING") {
      await db
        .update(contracts)
        .set({ status: "INACTIVE" })
        .where(eq(contracts.id, existing.id));
    }
    return {
      error:
        "This contract link has expired after 7 days. Please contact Squeaky Kleaners so our team can resend a fresh link.",
    };
  }
  if (existing.status !== "PENDING") {
    return {
      error: "This contract has already been signed and locked.",
      downloadUrl: `/api/contract/${token}/pdf`,
    };
  }

  const values = normalizeContractForm({
    fullLegalName: formData.get("fullLegalName"),
    abn: formData.get("abn"),
    address: formData.get("address"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    emergencyName: formData.get("emergencyName"),
    emergencyRelationship: formData.get("emergencyRelationship"),
    emergencyPhone: formData.get("emergencyPhone"),
    bankAccountName: formData.get("bankAccountName"),
    bankBsb: formData.get("bankBsb"),
    bankAccountNumber: formData.get("bankAccountNumber"),
    gstRegistered: formData.get("gstRegistered"),
    insuranceProvider: formData.get("insuranceProvider"),
    insurancePolicyNumber: formData.get("insurancePolicyNumber"),
    startDate: formData.get("startDate"),
  });

  const fieldErrors = validateContractForm(values, existing.templateType);
  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: "Please fix the highlighted fields before signing.",
      fieldErrors,
    };
  }

  const acceptUnderstanding = formData.get("acceptUnderstanding") === "on";
  const acceptIndependent = formData.get("acceptIndependent") === "on";
  const acceptTerms = formData.get("acceptTerms") === "on";
  if (!acceptUnderstanding || !acceptIndependent || !acceptTerms) {
    const tpl = getContractTemplate(existing.templateType);
    return {
      error: `Please tick all three acceptance confirmations in Section ${tpl.sectionCount} before signing.`,
    };
  }

  const signatureType = String(formData.get("signatureType") || "").trim();
  const signatureData = String(formData.get("signatureData") || "");
  const sigErr = validateSignature(signatureType, signatureData);
  if (sigErr) {
    return { error: sigErr, signatureError: sigErr };
  }

  const reqHeaders = await headers();
  const signerIp =
    reqHeaders.get("cf-connecting-ip") ||
    reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    reqHeaders.get("x-real-ip") ||
    "unknown";
  const signerUserAgent = (reqHeaders.get("user-agent") || "unknown").slice(
    0,
    240
  );
  const now = new Date().toISOString();

  // Preserve pre-populated Schedule A Role Details when signing a Remote Staff & Role Agreement
  let preservedRoleSchedule: RoleScheduleDetails | undefined;
  if (
    (existing.templateType === "ROLE_AGREEMENT" ||
      existing.templateType === "REMOTE_NEPAL") &&
    existing.formData
  ) {
    try {
      const pre = JSON.parse(existing.formData) as Partial<ContractFormValues>;
      if (pre.roleSchedule) preservedRoleSchedule = pre.roleSchedule;
    } catch {
      // ignore
    }
  }
  const finalFormValues: ContractFormValues = preservedRoleSchedule
    ? { ...values, roleSchedule: preservedRoleSchedule }
    : values;

  // Atomic lock: only update if still PENDING
  const updated = await db
    .update(contracts)
    .set({
      recipientName: values.fullLegalName,
      recipientEmail: values.email,
      startDate: values.startDate,
      status: "SIGNED",
      formData: JSON.stringify(finalFormValues),
      signatureType,
      signatureData,
      signedAt: now,
      signerIp,
      signerUserAgent,
    })
    .where(and(eq(contracts.id, existing.id), eq(contracts.status, "PENDING")))
    .returning({ id: contracts.id });

  if (updated.length === 0) {
    return {
      error: "This contract has already been signed and locked.",
      downloadUrl: `/api/contract/${token}/pdf`,
    };
  }

  const baseUrl = await getAppBaseUrl();
  const publicContractUrl = `${baseUrl}/contract/${token}`;

  // Email signed confirmation with link to the contract page (not raw PDF)
  const signedEmail = buildContractSignedEmail({
    name: values.fullLegalName,
    contractId: existing.id,
    contractUrl: publicContractUrl,
    signedAt: formatAuDateTime(now),
  });
  await sendNotification(db, {
    channel: "EMAIL",
    recipientContact: values.email,
    eventType: "CONTRACT_SIGNED_COPY",
    title: signedEmail.subject,
    message: signedEmail.text,
    html: signedEmail.html,
    entityType: "CONTRACT",
    entityId: existing.id,
  });

  // Notify CRM Managers & Owners in-app
  await notifyManagersAndOwners(db, {
    eventType: "CONTRACT_SIGNED",
    title: `Contract Signed: ${existing.id} (${values.fullLegalName})`,
    message: `${values.fullLegalName} (ABN ${values.abn}) signed their ${existing.roleTitle} agreement. Open Contracts to download PDF or Import as Staff.`,
    entityType: "CONTRACT",
    entityId: existing.id,
  });

  // Also notify the original sender (e.g. Sales Rep) if they aren't a Manager/Owner
  const senderGroups = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, existing.sentById));
  const senderIsManagement = senderGroups.some(
    (g) =>
      g.groupId === "OWNER" ||
      g.groupId === "MANAGER" ||
      g.groupId === "DEVELOPER"
  );
  if (!senderIsManagement) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: existing.sentById,
      eventType: "CONTRACT_SIGNED",
      title: `Contract Signed: ${existing.id} (${values.fullLegalName})`,
      message: `${values.fullLegalName} signed the ${existing.roleTitle} agreement you sent. Open Contracts to download PDF or Import as Staff.`,
      entityType: "CONTRACT",
      entityId: existing.id,
    });
  }

  revalidatePath(`/contract/${token}`);
  revalidatePath("/contracts");
  revalidatePath("/sales");
  revalidatePath("/admin");
  revalidatePath("/notifications");

  return {
    ok: true,
    downloadUrl: `/api/contract/${token}/pdf`,
    signedAt: now,
  };
}

interface ImportStaffState {
  error?: string;
  imported?: {
    userId: string;
    name: string;
    email: string;
    username: string;
    staffCode: string;
    roleGroup: GroupId;
    temporaryPassword: string;
  };
}

/**
 * One-click import of a SIGNED contract into CRM Staff (+ Cleaner profile if CLEANER role).
 * Prevents duplicate imports by locking status to IMPORTED and storing importedUserId.
 */
export async function importContractToStaffAction(
  _prevState: ImportStaffState | undefined,
  formData: FormData
): Promise<ImportStaffState> {
  const actor = await requirePermission("contracts:manage");
  const db = await getDb();

  const contractId = String(formData.get("contractId") || "").trim();
  const groupRaw = String(formData.get("groupId") || "CLEANER").trim();
  const groupId: ImportableGroupId = (
    IMPORTABLE_GROUPS as readonly string[]
  ).includes(groupRaw)
    ? (groupRaw as ImportableGroupId)
    : "CLEANER";
  const commissionPctRaw = formData.get("commissionPct");
  const commissionPctNum =
    commissionPctRaw !== null && String(commissionPctRaw).trim() !== ""
      ? Number(commissionPctRaw)
      : groupId === "SALES_REP"
        ? 10
        : 0;
  const commissionRate =
    Number.isFinite(commissionPctNum) && commissionPctNum >= 0
      ? Math.min(commissionPctNum, 100) / 100
      : 0;

  if (!contractId) return { error: "Contract ID is required." };

  const contract = (
    await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, contractId))
      .limit(1)
  )[0];

  if (!contract) return { error: "Contract not found." };
  if (contract.templateType === "ROLE_AGREEMENT") {
    return {
      error:
        "Schedule A Role Agreements belong to an already-imported employee and do not need to be imported again.",
    };
  }
  if (contract.status === "IMPORTED" || contract.importedUserId) {
    return { error: "This contract has already been imported to Staff." };
  }
  if (contract.status !== "SIGNED" || !contract.formData) {
    return { error: "Contract must be signed before importing to Staff." };
  }

  const parsed = JSON.parse(contract.formData) as ContractFormValues;
  const email = (parsed.email || contract.recipientEmail).trim().toLowerCase();
  const name = (parsed.fullLegalName || contract.recipientName).trim();

  // Check for existing user with same email
  const existingUser = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)
  )[0];
  if (existingUser) {
    return {
      error: `A staff account with email ${email} already exists (${existingUser.id}).`,
    };
  }

  const userId = await nextRecordId(db, "USER");
  const staffCode = await nextRecordId(db, ROLE_CODE_MAP[groupId]);
  const usernameBase = email
    .split("@")[0]
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 20);
  const username = `${usernameBase || "staff"}_${staffCode.slice(-3).toLowerCase()}`;

  const temporaryPassword = generateTemporaryPassword(12);
  const passwordHash = await hashPassword(temporaryPassword);
  const now = new Date().toISOString();

  await db.insert(users).values({
    id: userId,
    staffCode,
    username,
    email,
    phone: parsed.phone || null,
    name,
    passwordHash,
    mustChangePassword: true,
    shift: "ANY",
    commissionRate,
    isActive: true,
    createdAt: now,
  });

  await db.insert(userGroups).values({ userId, groupId });

  if (groupId === "CLEANER") {
    const cleanerId = await nextRecordId(db, "CLEANER");
    const cleanerNotes = [
      `Imported from Contract ${contract.id}`,
      `ABN: ${parsed.abn}`,
      `Address: ${parsed.address}`,
      parsed.emergencyName || parsed.emergencyPhone
        ? `Emergency: ${parsed.emergencyName || ""} ${parsed.emergencyRelationship ? `(${parsed.emergencyRelationship})` : ""} ${parsed.emergencyPhone || ""}`.replace(/\s+/g, " ").trim()
        : null,
      parsed.bankAccountName || parsed.bankBsb || parsed.bankAccountNumber
        ? `Bank: ${parsed.bankAccountName || "—"} | BSB ${parsed.bankBsb || "—"} | Acc ${parsed.bankAccountNumber || "—"}`
        : null,
      parsed.gstRegistered ? "GST Registered: Yes" : "GST Registered: No",
      parsed.insuranceProvider
        ? `Insurance: ${parsed.insuranceProvider} ${parsed.insurancePolicyNumber || ""}`.trim()
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    await db.insert(cleaners).values({
      id: cleanerId,
      userId,
      name,
      phone: parsed.phone || "Pending phone",
      email,
      serviceAreas: "Greater Sydney",
      availability: "Mon-Sat",
      agreedRate: contract.payRate > 0 ? contract.payRate : 35,
      rateType:
        contract.payRate > 0 && contract.payType !== "PERCENTAGE"
          ? "FLAT"
          : "PERCENTAGE",
      isActive: true,
      notes: cleanerNotes,
      createdAt: now,
    });
  }

  await db
    .update(contracts)
    .set({
      status: "IMPORTED",
      importedUserId: userId,
      importedAt: now,
    })
    .where(eq(contracts.id, contract.id));

  await logAudit(db, {
    actorId: actor.id,
    action: "CONTRACT_IMPORTED_TO_STAFF",
    entityType: "CONTRACT",
    entityId: contract.id,
    details: { userId, staffCode, username, email, groupId },
  });

  // Email welcome credentials to new staff member
  const welcomeEmail = buildTemporaryPasswordEmail({
    name,
    email,
    username,
    staffCode,
    temporaryPassword,
    reason: "NEW_ACCOUNT",
  });
  await sendNotification(db, {
    channel: "EMAIL",
    recipientUserId: userId,
    recipientContact: email,
    eventType: "USER_TEMP_PASSWORD",
    title: welcomeEmail.subject,
    message: welcomeEmail.text,
    html: welcomeEmail.html,
    entityType: "USER",
    entityId: userId,
  });

  // Notify original sender (e.g. Sales Rep) when their contract is imported to Staff
  if (
    contract.sentById &&
    contract.sentById !== actor.id &&
    !actor.groups.includes("DEVELOPER")
  ) {
    await sendNotification(db, {
      channel: "IN_APP",
      recipientUserId: contract.sentById,
      eventType: "CONTRACT_IMPORTED",
      title: `Contract Imported to Staff: ${contract.id}`,
      message: `${actor.name} imported ${name} as ${staffCode} (${groupId}) from Contract ${contract.id}.`,
      entityType: "CONTRACT",
      entityId: contract.id,
    });
  }

  revalidatePath(`/contract/${contract.token}`);
  revalidatePath("/contracts");
  revalidatePath("/sales");
  revalidatePath("/admin");
  revalidatePath("/cleaners");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");

  return {
    imported: {
      userId,
      name,
      email,
      username,
      staffCode,
      roleGroup: groupId,
      temporaryPassword,
    },
  };
}

/**
 * Only OWNER (Admin) and DEVELOPER (permission: records:delete) can delete contracts.
 */
export async function deleteContractAction(formData: FormData) {
  const actor = await requirePermission("records:delete");
  const db = await getDb();

  const contractId = String(formData.get("contractId") || "").trim();
  if (!contractId) throw new Error("Contract ID is required.");

  const existing = (
    await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, contractId))
      .limit(1)
  )[0];
  if (!existing) throw new Error("Contract not found.");

  await db.delete(contracts).where(eq(contracts.id, contractId));

  await logAudit(db, {
    actorId: actor.id,
    action: "CONTRACT_DELETED",
    entityType: "CONTRACT",
    entityId: contractId,
    details: {
      recipientName: existing.recipientName,
      recipientEmail: existing.recipientEmail,
      status: existing.status,
    },
  });

  revalidatePath(`/contract/${existing.token}`);
  revalidatePath("/contracts");
}

interface SendRoleAgreementState {
  error?: string;
  sent?: {
    id: string;
    recipientEmail: string;
    assignedRole: string;
    contractUrl: string;
    emailStatus: string;
  };
}

/**
 * Sends Schedule A — Role Agreement & Appointment Form (Nepal Team) from Admin -> Staff Directory.
 * Automatically populates the staff member's assigned CRM role, reporting line, shift, ID, and KPIs.
 */
export async function sendRoleAgreementAction(
  _prevState: SendRoleAgreementState | undefined,
  formData: FormData
): Promise<SendRoleAgreementState> {
  const actor = await requirePermission("contracts:remote_nepal");
  if (
    !actor.groups.includes("OWNER") &&
    !actor.groups.includes("DEVELOPER")
  ) {
    return {
      error:
        "Only Admin (Owner) and Developer can send the Remote Staff & Role Agreement.",
    };
  }
  const db = await getDb();

  const targetUserId = String(formData.get("userId") || "").trim();
  const sourceContractId = String(formData.get("sourceContractId") || "").trim();

  let importedUserId = targetUserId;
  let source: (typeof contracts.$inferSelect) | null = null;

  if (sourceContractId) {
    source =
      (
        await db
          .select()
          .from(contracts)
          .where(eq(contracts.id, sourceContractId))
          .limit(1)
      )[0] || null;
    if (source?.importedUserId) {
      importedUserId = source.importedUserId;
    }
  }

  if (!importedUserId) {
    return { error: "Select an active staff user from Admin → Staff Directory." };
  }

  const importedUser = (
    await db
      .select()
      .from(users)
      .where(eq(users.id, importedUserId))
      .limit(1)
  )[0];

  if (!importedUser) {
    return { error: "Staff account not found." };
  }

  // Look up their most recent imported contract (if any) to reuse Citizenship/PAN ID & address
  if (!source) {
    const linked = await db
      .select()
      .from(contracts)
      .where(eq(contracts.importedUserId, importedUser.id));
    source =
      linked.find((c) => c.templateType !== "ROLE_AGREEMENT" && c.formData) ||
      linked[0] ||
      null;
  }

  const roleRows = await db
    .select({ groupId: userGroups.groupId })
    .from(userGroups)
    .where(eq(userGroups.userId, importedUser.id));
  const groupIds = roleRows.map((r) => r.groupId);

  const defaults = getDefaultRoleScheduleForGroups(groupIds, importedUser.shift);

  let prevForm: Partial<ContractFormValues> = {};
  if (source?.formData) {
    try {
      prevForm = JSON.parse(source.formData) as Partial<ContractFormValues>;
    } catch {
      prevForm = {};
    }
  }

  const assignedRole =
    String(formData.get("assignedRole") || "").trim() || defaults.assignedRole;
  const reportingTo =
    String(formData.get("reportingTo") || "").trim() || defaults.reportingTo;
  const employmentTypeHours =
    String(formData.get("employmentTypeHours") || "").trim() ||
    "Full-Time Remote (40 hrs/week)";
  const selectedShift =
    String(formData.get("selectedShift") || "").trim() ||
    defaults.selectedShift;
  const agreedCompensation =
    String(formData.get("agreedCompensation") || "").trim() ||
    (source && source.payRate > 0
      ? formatPayStructure(source.payType, source.payRate)
      : "As agreed in writing with Director");
  const dutiesKpis =
    String(formData.get("dutiesKpis") || "").trim() || defaults.dutiesKpis;
  const startDate =
    String(formData.get("startDate") || "").trim() ||
    prevForm.startDate ||
    source?.startDate ||
    new Date().toISOString().slice(0, 10);

  const roleSchedule: RoleScheduleDetails = {
    sourceContractId: source?.id,
    importedUserId: importedUser.id,
    assignedRole,
    workMode: "Remote — Operating from Nepal",
    reportingTo,
    probationPeriod: "3 Months from Start Date (see Section 3 below)",
    employmentTypeHours,
    selectedShift,
    agreedCompensation,
    dutiesKpis,
  };

  const prefilledForm: ContractFormValues = {
    fullLegalName: importedUser.name || prevForm.fullLegalName || "",
    abn: prevForm.abn || "",
    address: prevForm.address || "Nepal",
    phone: importedUser.phone || prevForm.phone || "",
    email: importedUser.email,
    emergencyName: prevForm.emergencyName || "",
    emergencyRelationship: prevForm.emergencyRelationship || "",
    emergencyPhone: prevForm.emergencyPhone || "",
    bankAccountName: prevForm.bankAccountName || "",
    bankBsb: prevForm.bankBsb || "",
    bankAccountNumber: prevForm.bankAccountNumber || "",
    gstRegistered: false,
    insuranceProvider: "",
    insurancePolicyNumber: "",
    startDate,
    roleSchedule,
  };

  const contractId = await nextRecordId(db, "CONTRACT");
  const token = generateSecureToken(24);
  const now = new Date().toISOString();

  await db.insert(contracts).values({
    id: contractId,
    token,
    templateType: "REMOTE_NEPAL",
    recipientName: prefilledForm.fullLegalName,
    recipientEmail: importedUser.email,
    roleTitle: assignedRole,
    payType: source?.payType || "FIXED",
    payRate: source?.payRate || 0,
    startDate,
    status: "PENDING",
    sentById: actor.id,
    createdAt: now,
    lastSentAt: now,
    formData: JSON.stringify(prefilledForm),
    importedUserId: importedUser.id,
  });

  const baseUrl = await getAppBaseUrl();
  const contractUrl = `${baseUrl}/contract/${token}`;

  const emailContent = buildContractRequestEmail({
    name: prefilledForm.fullLegalName,
    contractId,
    contractUrl,
    roleTitle: `Remote Staff & Role Agreement (${assignedRole})`,
    startDate,
    senderName: actor.name,
  });

  const notifId = await sendNotification(db, {
    channel: "EMAIL",
    recipientContact: importedUser.email,
    eventType: "CONTRACT_SENT",
    title: emailContent.subject,
    message: emailContent.text,
    html: emailContent.html,
    entityType: "CONTRACT",
    entityId: contractId,
  });

  const notifRow = (
    await db
      .select({ status: notifications.status })
      .from(notifications)
      .where(eq(notifications.id, notifId))
      .limit(1)
  )[0];

  await logAudit(db, {
    actorId: actor.id,
    action: "ROLE_AGREEMENT_SENT",
    entityType: "CONTRACT",
    entityId: contractId,
    details: {
      sourceContractId: source?.id || null,
      importedUserId: importedUser.id,
      recipientEmail: importedUser.email,
      assignedRole,
      reportingTo,
      selectedShift,
      employmentTypeHours,
    },
  });

  revalidatePath("/contracts");
  revalidatePath("/sales");
  revalidatePath("/admin");

  return {
    sent: {
      id: contractId,
      recipientEmail: importedUser.email,
      assignedRole,
      contractUrl,
      emailStatus: notifRow?.status || "QUEUED",
    },
  };
}
