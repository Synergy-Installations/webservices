import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import { parseCapabilities } from "@com.synergy/frontend-backend-dashboard/montageCapabilities";
import { requireMontageAdmin, json } from "../../_auth";
import { companyRoute } from "../../../_company";

async function handlePatch(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const body = await req.json();
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.color !== undefined) update.color = body.color;
    if (body.active !== undefined) update.active = body.active;
    if (body.capabilities !== undefined) {
      try {
        update.capabilities = parseCapabilities(body.capabilities);
      } catch {
        return json({ success: false, error: "INVALID_CAPABILITIES" }, 400);
      }
    }

    const team = await Team.findByIdAndUpdate(params.id, update, {
      new: true,
    }).lean();
    if (!team) return json({ success: false, error: "Not found" }, 404);
    return json({ success: true, data: team });
  } catch (error) {
    return json({ success: false, error: String(error) }, 400);
  }
}

export const PATCH = companyRoute(handlePatch);
