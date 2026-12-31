import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { deleteBlock } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import { canManageTeamBlocks } from "@com.synergy/frontend-backend-dashboard/access";
import { requireMontageViewer, json } from "../../_auth";
import { companyRoute } from "../../../_company";

async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }
  await dbConnect();

  try {
    const block = await TeamDayOccupancy.findOne({
      _id: params.id,
      type: "block",
    }).lean<any>();
    if (!block) return json({ success: false, error: "Not found" }, 404);
    if (!canManageTeamBlocks(gate.ctx, String(block.teamId))) {
      return json({ success: false, error: "Forbidden" }, 403);
    }
    if (block.source === "external") {
      return json({ success: false, error: "EXTERNAL_BLOCK" }, 409);
    }
    await deleteBlock(params.id);
    return json({ success: true });
  } catch (error: any) {
    return json(
      { success: false, error: String(error?.message ?? error) },
      400
    );
  }
}

export const DELETE = companyRoute(handleDelete);
