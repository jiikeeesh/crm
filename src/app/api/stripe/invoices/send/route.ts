import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import {
  fetchStripeInvoiceById,
  sendStripeInvoiceViaStripe,
} from "@/lib/stripe-invoices";
import { generateLeadQuoteInvoicePdf } from "@/lib/quote-pdf";
import { buildStripeInvoiceEmail } from "@/lib/titan-smtp";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (
    !hasPermission(user, "invoices:manage") &&
    !hasPermission(user, "finance:view")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      invoiceId?: string;
      recipientEmail?: string | null;
      recipientPhone?: string | null;
      customerName?: string | null;
      customMessage?: string | null;
      jobId?: string | null;
      leadId?: string | null;
      sendChannels?: string[];
    };

    const invoiceId = String(body.invoiceId || "").trim();
    if (!invoiceId) {
      return NextResponse.json(
        { error: "Valid Square Invoice ID (e.g. inv:0-...) is required." },
        { status: 400 }
      );
    }

    const channels = Array.from(
      new Set(
        (Array.isArray(body.sendChannels) ? body.sendChannels : ["EMAIL"])
          .map((c) => String(c).trim().toUpperCase())
          .filter(
            (c) =>
              c === "EMAIL" ||
              c === "WHATSAPP" ||
              c === "SMS" ||
              c === "SQUARE" ||
              c === "STRIPE"
          )
      )
    );

    if (channels.length === 0) {
      return NextResponse.json(
        { error: "Select at least one delivery channel." },
        { status: 400 }
      );
    }

    let invoice = await fetchStripeInvoiceById(invoiceId);
    const sentVia: string[] = [];

    // Trigger Square native invoice publish/send if selected (only valid for DRAFT)
    if (channels.includes("SQUARE") || channels.includes("STRIPE")) {
      if (invoice.status === "DRAFT") {
        invoice = await sendStripeInvoiceViaStripe(invoice.id);
        sentVia.push("Square Invoice Published");
      } else {
        sentVia.push("Square Hosted Link Ready");
      }
    }

    const targetEmail = (
      body.recipientEmail ||
      invoice.customerEmail ||
      ""
    ).trim();
    const targetPhone = (body.recipientPhone || "").trim();
    const targetName = (
      body.customerName ||
      invoice.customerName ||
      "Valued Customer"
    ).trim();
    const customMessage = (body.customMessage || "").trim() || null;
    const refJobId = body.jobId || invoice.metadata.jobId || null;
    const refLeadId = body.leadId || invoice.metadata.leadId || null;
    const invoiceNum = invoice.number || invoice.id;
    const primaryUrl =
      invoice.hostedInvoiceUrl || invoice.invoicePdf || "";

    const db = await getDb();

    if (channels.includes("EMAIL")) {
      if (!targetEmail || !targetEmail.includes("@")) {
        return NextResponse.json(
          {
            error:
              "A valid customer email address is required to send via sales@squeakykleaners.com.au.",
          },
          { status: 400 }
        );
      }

      // Attach official Squeaky Kleaners PDF copy of the Square invoice
      const attachments: {
        filename: string;
        contentType: string;
        base64: string;
      }[] = [];
      const safeNum = invoiceNum.replace(/[^a-zA-Z0-9_-]/g, "");
      if (invoice.invoicePdf) {
        try {
          const pdfRes = await fetch(invoice.invoicePdf, { cache: "no-store" });
          if (pdfRes.ok) {
            const pdfBytes = await pdfRes.arrayBuffer();
            if (pdfBytes.byteLength > 0 && pdfBytes.byteLength <= 10 * 1024 * 1024) {
              attachments.push({
                filename: `Squeaky-Kleaners-Invoice-${safeNum || invoice.id}.pdf`,
                contentType: "application/pdf",
                base64: Buffer.from(pdfBytes).toString("base64"),
              });
            }
          }
        } catch {
          // fall through to local PDF
        }
      }
      if (attachments.length === 0) {
        try {
          const pdfBytes = await generateLeadQuoteInvoicePdf({
            leadId: refJobId || refLeadId || invoiceNum,
            customerName: targetName,
            customerEmail: targetEmail,
            customerPhone: targetPhone || null,
            serviceType: invoice.description || "Cleaning Service Invoice",
            serviceAddress: `Square Invoice ${invoiceNum}`,
            preferredDate: invoice.dueDate,
            totalAmount: invoice.total > 0 ? invoice.total : invoice.amountDue,
            issuedAt: invoice.createdAt,
            approvalUrl: primaryUrl || "https://squeakykleaners.com.au",
            documentKind: "TAX_INVOICE",
          });
          attachments.push({
            filename: `Squeaky-Kleaners-Invoice-${safeNum || "Square"}.pdf`,
            contentType: "application/pdf",
            base64: Buffer.from(pdfBytes).toString("base64"),
          });
        } catch {
          // Best-effort PDF attachment
        }
      }

      const emailContent = buildStripeInvoiceEmail({
        customerName: targetName,
        invoiceNumber: invoiceNum,
        invoiceId: invoice.id,
        status: invoice.status,
        total: invoice.total,
        amountDue: invoice.amountDue,
        currency: invoice.currency,
        description: invoice.description,
        hostedInvoiceUrl: invoice.hostedInvoiceUrl,
        invoicePdf: invoice.invoicePdf,
        jobId: refJobId,
        customMessage,
        hasPdfAttachment: attachments.length > 0,
      });

      await sendNotification(db, {
        channel: "EMAIL",
        recipientContact: targetEmail,
        eventType: "SQUARE_INVOICE_SENT",
        title: emailContent.subject,
        message: emailContent.text,
        html: emailContent.html,
        entityType: refJobId ? "JOB" : refLeadId ? "LEAD" : "PAYMENT",
        entityId: refJobId || refLeadId || invoice.id,
        senderProfile: "SALES",
        attachments: attachments.length > 0 ? attachments : undefined,
      });
      sentVia.push(
        attachments.length > 0
          ? `Email with PDF attached (${targetEmail})`
          : `Email (${targetEmail})`
      );
    }

    if (channels.includes("WHATSAPP") || channels.includes("SMS")) {
      if (!targetPhone) {
        return NextResponse.json(
          {
            error:
              "Customer phone number is required to send via WhatsApp or SMS.",
          },
          { status: 400 }
        );
      }
      const smsMsg = `${customMessage ? `${customMessage}\n\n` : ""}Hi ${targetName}, here is your Squeaky Kleaners invoice ${invoiceNum} (A$${invoice.total.toFixed(2)} ${invoice.currency} — ${invoice.status})${primaryUrl ? `: ${primaryUrl}` : ""}`;
      if (channels.includes("WHATSAPP")) {
        await sendNotification(db, {
          channel: "WHATSAPP",
          recipientContact: targetPhone,
          eventType: "STRIPE_INVOICE_SENT",
          title: `Squeaky Kleaners Invoice ${invoiceNum}`,
          message: smsMsg,
          entityType: refJobId ? "JOB" : refLeadId ? "LEAD" : "PAYMENT",
          entityId: refJobId || refLeadId || invoice.id,
        });
        sentVia.push("WhatsApp");
      }
      if (channels.includes("SMS")) {
        await sendNotification(db, {
          channel: "SMS",
          recipientContact: targetPhone,
          eventType: "STRIPE_INVOICE_SENT",
          title: `Squeaky Kleaners Invoice ${invoiceNum}`,
          message: smsMsg,
          entityType: refJobId ? "JOB" : refLeadId ? "LEAD" : "PAYMENT",
          entityId: refJobId || refLeadId || invoice.id,
        });
        sentVia.push("SMS");
      }
    }

    await logAudit(db, {
      actorId: user.id,
      action: "SQUARE_INVOICE_SENT",
      entityType: refJobId ? "JOB" : refLeadId ? "LEAD" : "PAYMENT",
      entityId: refJobId || refLeadId || invoice.id,
      details: {
        invoiceId: invoice.id,
        invoiceNumber: invoiceNum,
        total: invoice.total,
        status: invoice.status,
        recipientEmail: targetEmail || null,
        sentVia,
      },
    });

    return NextResponse.json({
      ok: true,
      invoice,
      sentVia,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not send Square invoice.",
      },
      { status: 400 }
    );
  }
}
