import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { userGroups, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { sendNotification } from "@/lib/notifications";
import {
  buildStaffBroadcastEmail,
  sendTitanEmail,
} from "@/lib/titan-smtp";

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Admin / Owner",
  MANAGER: "Manager",
  SALES_REP: "Sales Rep",
  CLEANER: "Cleaner",
  DESIGN: "Design",
  DEVELOPER: "Developer",
};

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isDeveloper = actor.groups.includes("DEVELOPER");
  if (!hasPermission(actor, "staff_mail:send")) {
    return NextResponse.json(
      {
        error:
          "Forbidden: missing staff_mail:send permission to send staff emails.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      mode?: "ALL" | "ROLES" | "SINGLE";
      roles?: string[];
      userId?: string;
      subject?: string;
      message?: string;
    };

    const mode = body.mode || "ALL";
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();

    if (!subject) {
      return NextResponse.json(
        { error: "Email subject is required." },
        { status: 400 }
      );
    }
    if (!message) {
      return NextResponse.json(
        { error: "Message body is required." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [allUsers, allUserGroups] = await Promise.all([
      db.select().from(users),
      db.select().from(userGroups),
    ]);

    const rolesByUser = new Map<string, string[]>();
    for (const ug of allUserGroups) {
      const list = rolesByUser.get(ug.userId) || [];
      list.push(ug.groupId);
      rolesByUser.set(ug.userId, list);
    }

    // Strict eligibility filter:
    // 1. Account must be active (isActive === true)
    // 2. Account must be functional (mustChangePassword === false — already changed temp password)
    // 3. Valid email address
    // 4. Hidden DEVELOPER rule: non-developers cannot see or target DEVELOPER accounts
    const eligibleUsers = allUsers.filter((u) => {
      if (!u.isActive) return false;
      if (u.mustChangePassword) return false;
      const email = (u.email || "").trim();
      if (!email || !email.includes("@")) return false;
      const uRoles = rolesByUser.get(u.id) || [];
      if (!isDeveloper && uRoles.includes("DEVELOPER")) return false;
      return true;
    });

    let targets = eligibleUsers;
    let audienceLabel = "All Active & Functional Staff";

    if (mode === "ROLES") {
      const selectedRoles = Array.from(
        new Set(
          (Array.isArray(body.roles) ? body.roles : [])
            .map((r) => String(r || "").trim().toUpperCase())
            .filter((r) => Boolean(r) && (isDeveloper || r !== "DEVELOPER"))
        )
      );
      if (selectedRoles.length === 0) {
        return NextResponse.json(
          { error: "Select at least one role to send to." },
          { status: 400 }
        );
      }
      targets = eligibleUsers.filter((u) => {
        const uRoles = rolesByUser.get(u.id) || [];
        return uRoles.some((r) => selectedRoles.includes(r));
      });
      audienceLabel = selectedRoles
        .map((r) => ROLE_LABELS[r] || r)
        .join(", ");
    } else if (mode === "SINGLE") {
      const targetUserId = String(body.userId || "").trim();
      if (!targetUserId) {
        return NextResponse.json(
          { error: "Select an employee to send to." },
          { status: 400 }
        );
      }
      targets = eligibleUsers.filter((u) => u.id === targetUserId);
      if (targets.length === 0) {
        return NextResponse.json(
          {
            error:
              "Selected employee is not eligible (must be active and have already changed their temporary password).",
          },
          { status: 400 }
        );
      }
      audienceLabel = targets[0].name;
    }

    if (targets.length === 0) {
      return NextResponse.json(
        {
          error:
            "No eligible employees matched (only active accounts that have already changed their temporary password receive staff emails).",
        },
        { status: 400 }
      );
    }

    const senderRoleLabel = isDeveloper ? "System Administrator" : "Admin";
    let sentCount = 0;
    const failedRecipients: { email: string; reason: string }[] = [];

    for (const recipient of targets) {
      const emailContent = buildStaffBroadcastEmail({
        recipientName: recipient.name,
        subject,
        message,
        senderName: actor.name,
        senderRoleLabel,
        audienceLabel,
      });

      const res = await sendTitanEmail({
        to: recipient.email.trim(),
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        senderProfile: "NOREPLY",
      });

      if (res.ok) {
        sentCount += 1;
        // Also record an in-app notification so the employee sees it inside CRM Alerts
        await sendNotification(db, {
          channel: "IN_APP",
          recipientUserId: recipient.id,
          eventType: "STAFF_BROADCAST_EMAIL",
          title: `Staff Announcement: ${subject}`,
          message,
          entityType: "USER",
          entityId: recipient.id,
        });
      } else {
        failedRecipients.push({
          email: recipient.email,
          reason: res.response,
        });
      }
    }

    await logAudit(db, {
      actorId: actor.id,
      action: "STAFF_BROADCAST_EMAIL_SENT",
      entityType: "USER",
      entityId: actor.id,
      details: {
        mode,
        audienceLabel,
        subject,
        targetedCount: targets.length,
        sentCount,
        failedCount: failedRecipients.length,
      },
    });

    return NextResponse.json({
      ok: sentCount > 0,
      sentCount,
      totalTargeted: targets.length,
      failedRecipients,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not send staff broadcast email.",
      },
      { status: 500 }
    );
  }
}
