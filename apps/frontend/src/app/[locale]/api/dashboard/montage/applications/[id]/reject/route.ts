import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import { requireMontageAdmin, json } from "../../../_auth";
import { companyRoute } from "../../../../_company";

/** Reject a pending application. Body: { reviewNote? } (shown to the user). */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const body = await req.json().catch(() => ({}));
  const reviewNote =
    typeof body?.reviewNote === "string"
      ? body.reviewNote.trim().slice(0, 2000)
      : null;

  const application = await MontageTeamApplication.findOneAndUpdate(
    { _id: params.id, status: "pending" },
    {
      $set: {
        status: "rejected",
        reviewNote: reviewNote || null,
        reviewedBy: gate.ctx.userId,
        reviewedAt: new Date(),
      },
    },
    { new: true }
  ).lean();
  if (!application) {
    return json({ success: false, error: "NOT_PENDING" }, 409);
  }
  return json({ success: true, data: application });
}

export const POST = companyRoute(handlePost);
