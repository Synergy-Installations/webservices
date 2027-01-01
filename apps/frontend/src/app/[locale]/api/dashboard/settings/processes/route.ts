import { NextRequest } from "next/server";
import { mayHaveHooks } from "@com.synergy/frontend-backend-dashboard/processes/hookSecret";
import { hookStates } from "@com.synergy/frontend-backend-dashboard/processes/hookStore";
import { processCounts } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openProcessSettings, processFailed } from "../../_processes";

/** For the list: how many run, and which addresses there are. */
async function handleGet(req: NextRequest) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  try {
    const [counts, hooks] = await Promise.all([processCounts(), hookStates()]);
    return json({
      success: true,
      data: { counts, hooks, mayHaveHooks: mayHaveHooks() },
    });
  } catch (error) {
    return processFailed(error);
  }
}

export const GET = companyRoute(handleGet);
