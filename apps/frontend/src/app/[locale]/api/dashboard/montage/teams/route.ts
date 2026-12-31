import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import { requireMontageAdmin, requireMontageViewer, json } from "../_auth";
import { companyRoute } from "../../_company";

/** Admins get every team, a Monteur only their own. */
async function handleGet(req: NextRequest) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  await dbConnect();

  const teams = await Team.find(
    ctx.isMontageAdmin ? {} : { _id: ctx.montageTeamId }
  )
    .sort({ name: 1 })
    .lean();
  return json({ success: true, data: teams });
}

async function handlePost(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const body = await req.json();
    const team = await Team.create({
      name: body.name,
      color: body.color,
      active: body.active ?? true,
    });
    return json({ success: true, data: team }, 201);
  } catch (error) {
    return json({ success: false, error: String(error) }, 400);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
