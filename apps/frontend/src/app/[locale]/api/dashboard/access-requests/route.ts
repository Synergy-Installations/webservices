import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { json, requireUser } from "../_auth";
import { failed } from "../_submitWrite";
import { listDecidableRequests } from "../_accessRequests";

/**
 * Open requests for access that the logged-in user may decide: all for full
 * admins, else those of the projects in which they hand out rights. An
 * empty list for everyone else (the dashboard then shows no card).
 */
export async function GET(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;

  try {
    await dbConnect();
    return json({
      success: true,
      data: await listDecidableRequests(gate.ctx),
    });
  } catch (error) {
    return failed(error);
  }
}
