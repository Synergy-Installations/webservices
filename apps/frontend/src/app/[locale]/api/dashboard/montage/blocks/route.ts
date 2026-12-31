import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { createBlock } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { canManageTeamBlocks } from "@com.synergy/frontend-backend-dashboard/access";
import { requireMontageViewer, json } from "../_auth";
import { companyRoute } from "../../_company";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BLOCK_DAYS = 366;

/**
 * Block a team over a date range (expands to working-day docs server-side).
 * Admins may block any team; Monteure only their own team.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const { teamId, from, to, reason } = await req.json();
    if (!teamId || !from || !to) {
      return json({ success: false, error: "teamId, from, to required" }, 400);
    }
    if (!DATE_KEY.test(from) || !DATE_KEY.test(to) || from > to) {
      return json({ success: false, error: "invalid date range" }, 400);
    }
    const spanDays =
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000;
    if (spanDays > MAX_BLOCK_DAYS) {
      return json({ success: false, error: "range too long" }, 400);
    }
    if (!canManageTeamBlocks(gate.ctx, String(teamId))) {
      return json({ success: false, error: "Forbidden" }, 403);
    }
    const result = await createBlock({
      teamId,
      from,
      to,
      reason: typeof reason === "string" ? reason.slice(0, 200) : undefined,
    });
    return json({ success: true, data: result }, 201);
  } catch (error: any) {
    if (error?.name === "ConflictError") {
      return json({ success: false, error: error.code }, 409);
    }
    return json(
      { success: false, error: String(error?.message ?? error) },
      400
    );
  }
}

export const POST = companyRoute(handlePost);
