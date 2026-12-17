import type { AuthUser, UserShift } from "./rbac";

export interface ShiftHandoffOption {
  value: string;
  label: string;
  target: "AM_SALES" | "PM_SALES" | "ALL_SALES" | "MANAGER_ADMIN";
}

/**
 * Resolves a user's effective shift (AM, PM, or ANY).
 * Falls back to checking the user's display name if shift is still ANY.
 */
export function resolveUserShift(
  user: Pick<AuthUser, "shift" | "name">
): UserShift {
  if (user.shift === "AM" || user.shift === "PM") {
    return user.shift;
  }
  const upper = user.name.toUpperCase();
  if (/\bPM\b|EVENING/.test(upper)) return "PM";
  if (/\bAM\b|MORNING/.test(upper)) return "AM";
  return "ANY";
}

export function isManagerOrOwner(user: Pick<AuthUser, "groups">): boolean {
  return (
    user.groups.includes("DEVELOPER") ||
    user.groups.includes("OWNER") ||
    user.groups.includes("MANAGER")
  );
}

/**
 * Returns the allowed Shift Handoff / routing options for the logged-in user:
 * - OWNER & MANAGER can freely send to anyone in Sales (AM, PM, All Sales, or Manager/Admin).
 * - PM Sales Reps can ONLY send to AM Sales or Manager / Admin.
 * - AM Sales Reps can ONLY send to PM Sales or Manager / Admin.
 */
export function getAllowedShiftOptions(
  user: Pick<AuthUser, "groups" | "shift" | "name">
): ShiftHandoffOption[] {
  if (isManagerOrOwner(user)) {
    return [
      {
        value: "To AM Shift (Morning Sales)",
        label: "Send to AM Shift (Morning Sales)",
        target: "AM_SALES",
      },
      {
        value: "To PM Shift (Evening Sales)",
        label: "Send to PM Shift (Evening Sales)",
        target: "PM_SALES",
      },
      {
        value: "To All Sales Team",
        label: "Send to All Sales Team",
        target: "ALL_SALES",
      },
      {
        value: "AM → PM Handoff",
        label: "AM → PM Handoff",
        target: "PM_SALES",
      },
      {
        value: "PM → AM Handoff",
        label: "PM → AM Handoff",
        target: "AM_SALES",
      },
      {
        value: "To Manager / Admin",
        label: "Manager / Admin Desk",
        target: "MANAGER_ADMIN",
      },
    ];
  }

  const shift = resolveUserShift(user);

  if (shift === "PM") {
    return [
      {
        value: "PM → AM Handoff",
        label: "Send to AM Shift (PM → AM Handoff)",
        target: "AM_SALES",
      },
      {
        value: "To Manager / Admin",
        label: "Send to Manager / Admin",
        target: "MANAGER_ADMIN",
      },
    ];
  }

  if (shift === "AM") {
    return [
      {
        value: "AM → PM Handoff",
        label: "Send to PM Shift (AM → PM Handoff)",
        target: "PM_SALES",
      },
      {
        value: "To Manager / Admin",
        label: "Send to Manager / Admin",
        target: "MANAGER_ADMIN",
      },
    ];
  }

  // Fallback for a Sales Rep whose shift hasn't been assigned yet
  return [
    {
      value: "AM → PM Handoff",
      label: "Send to PM Shift (AM → PM Handoff)",
      target: "PM_SALES",
    },
    {
      value: "PM → AM Handoff",
      label: "Send to AM Shift (PM → AM Handoff)",
      target: "AM_SALES",
    },
    {
      value: "To Manager / Admin",
      label: "Send to Manager / Admin",
      target: "MANAGER_ADMIN",
    },
  ];
}

export function getShiftRoutingHint(
  user: Pick<AuthUser, "groups" | "shift" | "name">
): string {
  if (isManagerOrOwner(user)) {
    return "As Manager/Admin, you can send lead updates freely to AM Sales, PM Sales, or the entire Sales team.";
  }
  const shift = resolveUserShift(user);
  if (shift === "PM") {
    return "You are on the PM Shift — you can send handoffs to the AM Shift or escalate to Manager / Admin.";
  }
  if (shift === "AM") {
    return "You are on the AM Shift — you can send handoffs to the PM Shift or escalate to Manager / Admin.";
  }
  return "Leave handoff updates for the next shift rep or escalate to Manager / Admin.";
}
