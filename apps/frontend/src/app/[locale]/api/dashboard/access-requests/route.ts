import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { listFromOtherCompanies } from "../_ownProjects";
import { failed } from "../_submitWrite";
import { listDecidableRequests } from "../_accessRequests";
import { companyRoute } from "../_company";

/**
 * Open requests for access that the logged-in user may decide: all for full
 * admins, else those of the projects in which they hand out rights. An
 * empty list for everyone else (the dashboard then shows no card).
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;

  try {
    await dbConnect();
    const { ctx } = gate;
    const [own, elsewhere] = await Promise.all([
      listDecidableRequests(ctx),
      listFromOtherCompanies(
        ctx,
        () => getClerkEmailAddresses(ctx.userId),
        listDecidableRequests
      ),
    ]);
    return json({ success: true, data: [...own, ...elsewhere] });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
