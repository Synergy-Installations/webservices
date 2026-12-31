import { NextRequest } from "next/server";
import {
  evaluate,
  parseRange,
} from "@com.synergy/frontend-backend-dashboard/closing/evaluation";
import { loadProjects } from "@com.synergy/frontend-backend-dashboard/closing/projects";
import { loadTeamDays } from "@com.synergy/frontend-backend-dashboard/closing/teamDays";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { getClerkEmailAddresses, json } from "../_auth";
import { openPrices } from "../partners/_prices";
import { readableSubmitsFilter } from "../_readableSubmits";
import { badRequest, failed } from "../_submitWrite";
import { companyRoute } from "../_company";

/**
 * ?from=…&to=…: the numbers of „Auswertung“, only about the Anfragen the
 * user may read. For who manages Angebote und Preise.
 */
async function handleGet(req: NextRequest) {
  const gate = await openPrices(req, "write", ["evaluation"]);
  if ("error" in gate) return gate.error;
  const { searchParams } = req.nextUrl;
  const range = parseRange(searchParams.get("from"), searchParams.get("to"));
  if ("error" in range) return badRequest(range.error);
  try {
    const { ctx } = gate;
    const [projects, teams] = await Promise.all([
      readableSubmitsFilter(ctx, () => getClerkEmailAddresses(ctx.userId)).then(
        loadProjects
      ),
      loadTeamDays(range.value),
    ]);
    return json({
      success: true,
      data: evaluate({
        projects,
        teams,
        range: range.value,
        today: todayInVienna(),
        dayOf: (at) => todayInVienna(new Date(at)),
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
