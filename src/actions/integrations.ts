"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { integrationSettings } from "@/db/schema";
import { invalidateIntegrationSettingsCache } from "@/lib/cache";
import { requirePermission, requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import {
  createStripeCheckoutLink,
  DEPOSIT_TOTAL_AUD,
} from "@/lib/stripe-checkout";
import { setSquareModeInDb, type SquareMode } from "@/lib/square-mode";

export async function updateIntegrationsAction(formData: FormData) {
  const actor = await requirePermission("admin:manage");
  const db = await getDb();

  const messagingProvider = String(
    formData.get("messagingProvider") || "NONE"
  ).trim();
  const messagingFrom =
    String(formData.get("messagingFrom") || "").trim() || null;
  const messagingWebhookUrl =
    String(formData.get("messagingWebhookUrl") || "").trim() || null;
  const notifyCustomerBooking = formData.get("notifyCustomerBooking") === "on";
  const notifyCleanerDispatch = formData.get("notifyCleanerDispatch") === "on";

  const paymentProviderRaw = String(
    formData.get("paymentProvider") || "SQUARE"
  ).trim();
  const paymentProvider = paymentProviderRaw === "NONE" ? "NONE" : "SQUARE";
  const paymentProviderApproved =
    formData.get("paymentProviderApproved") === "on";
  const paymentLinkBaseUrl =
    String(formData.get("paymentLinkBaseUrl") || "").trim() || null;
  const payIdIdentifier = null;
  const isDeveloper = actor.groups.includes("DEVELOPER");
  const squareModeRaw = String(formData.get("squareMode") || "")
    .trim()
    .toLowerCase();
  const squareMode: SquareMode | null =
    isDeveloper && (squareModeRaw === "production" || squareModeRaw === "sandbox")
      ? squareModeRaw
      : null;

  if (squareMode) {
    await setSquareModeInDb(db, squareMode);
  }

  const now = new Date().toISOString();

  await db
    .insert(integrationSettings)
    .values({
      id: "DEFAULT",
      messagingProvider,
      messagingFrom,
      messagingWebhookUrl,
      notifyCustomerBooking,
      notifyCleanerDispatch,
      paymentProvider,
      paymentProviderApproved,
      paymentLinkBaseUrl,
      payIdIdentifier,
      updatedById: actor.id,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: integrationSettings.id,
      set: {
        messagingProvider,
        messagingFrom,
        messagingWebhookUrl,
        notifyCustomerBooking,
        notifyCleanerDispatch,
        paymentProvider,
        paymentProviderApproved,
        paymentLinkBaseUrl,
        payIdIdentifier,
        updatedById: actor.id,
        updatedAt: now,
      },
    });

  await logAudit(db, {
    actorId: actor.id,
    action: "INTEGRATIONS_UPDATED",
    entityType: "GROUP",
    entityId: "DEFAULT",
    details: {
      messagingProvider,
      notifyCustomerBooking,
      notifyCleanerDispatch,
      paymentProvider,
      paymentProviderApproved,
      squareMode: squareMode || undefined,
    },
  });

  invalidateIntegrationSettingsCache();
  revalidatePath("/admin");
  revalidatePath("/leads");
  revalidatePath("/jobs");
  revalidatePath("/finance");
}

export async function createPaymentLinkAction(formData: FormData) {
  const actor = await requireUser();
  if (
    !hasPermission(actor, "deposit:submit") &&
    !hasPermission(actor, "finance:record")
  ) {
    throw new Error("Forbidden: missing permission to create payment links.");
  }

  const db = await getDb();
  const leadId = String(formData.get("leadId") || "").trim() || null;
  const jobId = String(formData.get("jobId") || "").trim() || null;
  const purposeRaw = String(formData.get("purpose") || "DEPOSIT").trim();
  const purpose: "DEPOSIT" | "BALANCE" =
    purposeRaw === "BALANCE" ? "BALANCE" : "DEPOSIT";
  const amount = Number(
    formData.get("amount") || (purpose === "DEPOSIT" ? DEPOSIT_TOTAL_AUD : 0)
  );

  const sendChannelsRaw = formData
    .getAll("sendChannels")
    .map((c) => String(c).trim().toUpperCase())
    .filter((c) => c === "EMAIL" || c === "SMS");
  const legacySendToCustomer = formData.get("sendToCustomer") === "on";
  const legacyChannel = String(formData.get("sendChannel") || "")
    .trim()
    .toUpperCase();

  const sendChannels = Array.from(
    new Set(
      sendChannelsRaw.length > 0
        ? sendChannelsRaw
        : legacySendToCustomer &&
            (legacyChannel === "EMAIL" || legacyChannel === "SMS")
          ? [legacyChannel]
          : []
    )
  ) as ("EMAIL" | "SMS")[];

  await createStripeCheckoutLink(db, {
    actorId: actor.id,
    leadId,
    jobId,
    purpose,
    amount,
    sendChannels,
  });

  if (leadId) revalidatePath(`/leads/${leadId}`);
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/finance");
  revalidatePath("/notifications");
}
