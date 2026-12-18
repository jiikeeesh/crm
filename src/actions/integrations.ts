"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nextRecordId } from "@/db/ids";
import { integrationSettings, jobs, leads, paymentLinks } from "@/db/schema";
import { requirePermission, requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import { buildPaymentRequestEmail } from "@/lib/titan-smtp";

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
    },
  });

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
  const purpose = String(formData.get("purpose") || "DEPOSIT").trim();
  const amount = Number(formData.get("amount") || 100);
  const sendChannelsRaw = formData
    .getAll("sendChannels")
    .map((c) => String(c).trim().toUpperCase())
    .filter((c) => c === "EMAIL" || c === "WHATSAPP" || c === "SMS");
  const legacySendToCustomer = formData.get("sendToCustomer") === "on";
  const legacyChannel = String(formData.get("sendChannel") || "")
    .trim()
    .toUpperCase();

  const sendChannels = Array.from(
    new Set(
      sendChannelsRaw.length > 0
        ? sendChannelsRaw
        : legacySendToCustomer &&
            (legacyChannel === "EMAIL" ||
              legacyChannel === "WHATSAPP" ||
              legacyChannel === "SMS")
          ? [legacyChannel]
          : []
    )
  ) as ("EMAIL" | "WHATSAPP" | "SMS")[];

  if ((!leadId && !jobId) || !Number.isFinite(amount) || amount <= 0) {
    throw new Error("Valid lead/job and positive amount are required.");
  }

  const cfg = (
    await db
      .select()
      .from(integrationSettings)
      .where(eq(integrationSettings.id, "DEFAULT"))
      .limit(1)
  )[0];

  if (!cfg || !cfg.paymentProviderApproved || cfg.paymentProvider === "NONE") {
    throw new Error(
      "No approved payment provider is active. Configure one in Admin → Integrations."
    );
  }

  const lead = leadId
    ? (await db.select().from(leads).where(eq(leads.id, leadId)).limit(1))[0]
    : null;
  const job = jobId
    ? (await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1))[0]
    : null;

  const resolvedLead =
    lead ||
    (job
      ? (
          await db
            .select()
            .from(leads)
            .where(eq(leads.id, job.leadId))
            .limit(1)
        )[0]
      : null);

  const linkId = await nextRecordId(db, "PAYMENT_LINK");
  const now = new Date().toISOString();
  const refTag = jobId || leadId || linkId;

  let generatedUrl = "";
  const providerTxId: string | null = null;

  // Square payment link generation
  if (cfg.paymentLinkBaseUrl) {
    const sep = cfg.paymentLinkBaseUrl.includes("?") ? "&" : "?";
    generatedUrl = `${cfg.paymentLinkBaseUrl}${sep}ref=${encodeURIComponent(
      linkId
    )}&amount=${amount.toFixed(2)}`;
  } else {
    generatedUrl = `https://checkout.square.site/pay/${linkId}?amount=${amount.toFixed(2)}&ref=${encodeURIComponent(refTag)}`;
  }

  await db.insert(paymentLinks).values({
    id: linkId,
    leadId: leadId || resolvedLead?.id || null,
    jobId,
    purpose,
    provider: "SQUARE",
    amount,
    url: generatedUrl,
    providerTransactionId: providerTxId,
    status: "PENDING",
    createdById: actor.id,
    createdAt: now,
  });

  if (
    sendChannels.length === 1 &&
    sendChannels[0] === "EMAIL" &&
    !resolvedLead?.email
  ) {
    throw new Error(
      "Customer email address is required to send via Email. Please add an email to this lead first."
    );
  }

  for (const ch of sendChannels) {
    if (ch === "EMAIL" && resolvedLead?.email) {
      const emailContent = buildPaymentRequestEmail({
        customerName: resolvedLead.customerName,
        refTag,
        linkId,
        purpose,
        amount,
        serviceType: job?.serviceType || resolvedLead.serviceType,
        serviceAddress: job?.serviceAddress || resolvedLead.address,
        quotedTotal: job?.totalAmount || resolvedLead.quotedAmount,
        paymentUrlOrDetails: generatedUrl,
        provider: cfg.paymentProvider,
      });
      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: resolvedLead.email,
        eventType: "PAYMENT_LINK_SENT",
        title: emailContent.subject,
        message: emailContent.text,
        html: emailContent.html,
        entityType: jobId ? "JOB" : "LEAD",
        entityId: jobId || resolvedLead.id,
      });
    } else if ((ch === "WHATSAPP" || ch === "SMS") && resolvedLead?.phone) {
      await sendNotification(db, {
        channel: ch,
        recipientContact: resolvedLead.phone,
        eventType: "PAYMENT_LINK_SENT",
        title: `Squeaky Kleaners Payment Request (${refTag})`,
        message: `Hi ${resolvedLead.customerName}, please complete your A$${amount.toFixed(2)} ${purpose.toLowerCase()} payment here: ${generatedUrl}`,
        entityType: jobId ? "JOB" : "LEAD",
        entityId: jobId || resolvedLead.id,
      });
    }
  }

  await logAudit(db, {
    actorId: actor.id,
    action: "PAYMENT_LINK_CREATED",
    entityType: jobId ? "JOB" : "LEAD",
    entityId: jobId || resolvedLead?.id || linkId,
    details: {
      linkId,
      provider: cfg.paymentProvider,
      purpose,
      amount,
      sendChannels,
    },
  });

  if (leadId) revalidatePath(`/leads/${leadId}`);
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/notifications");
}
