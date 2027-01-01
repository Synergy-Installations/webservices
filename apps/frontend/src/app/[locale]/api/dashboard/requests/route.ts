import { NextRequest } from "next/server";
import { waitingProjects } from "@com.synergy/frontend-backend-dashboard/requests/overviewStore";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { failed } from "../_submitWrite";
import { openOverview } from "./_overview";

/** Every project where somebody is waited for, or something has come in. */
async function handleGet(req: NextRequest) {
  const gate = await openOverview(req);
  if ("error" in gate) return gate.error;
  try {
    return json({
      success: true,
      data: { projects: await waitingProjects(gate.ctx, gate.readable) },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "overview" });
