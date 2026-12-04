import { NextRequest } from "next/server";
import { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { getCurrentUser, json } from "../_auth";

export { json };

export interface MontageAdmin {
  userId: string;
}

/**
 * Montagekalender admin gate (planning, rescheduling, team management).
 * Rights come from MongoDB ("all:*" or "montage:*"), see ../_auth.ts.
 */
export async function requireMontageAdmin(
  req: NextRequest
): Promise<{ admin: MontageAdmin; ctx: AccessContext } | { error: Response }> {
  const ctx = await getCurrentUser(req);
  if (!ctx) {
    return { error: json({ success: false, error: "Unauthorized" }, 401) };
  }
  if (!ctx.isMontageAdmin) {
    return { error: json({ success: false, error: "Forbidden" }, 403) };
  }
  return { admin: { userId: ctx.userId }, ctx };
}

/**
 * Gate for everything an approved Monteur may also do (view the calendar of
 * their own team, block / unblock own days). Admins always pass.
 */
export async function requireMontageViewer(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const ctx = await getCurrentUser(req);
  if (!ctx) {
    return { error: json({ success: false, error: "Unauthorized" }, 401) };
  }
  if (!ctx.isMontageAdmin && !ctx.montageTeamId) {
    return { error: json({ success: false, error: "Forbidden" }, 403) };
  }
  return { ctx };
}
