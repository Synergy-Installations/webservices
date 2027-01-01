import { NextRequest } from "next/server";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { processSettings } from "@com.synergy/frontend-backend-dashboard/processes/settings";
import { namesFor } from "@com.synergy/frontend-backend-dashboard/processes/serverNames";
import {
  readProjectId,
  readTryChoices,
  tryProcess,
} from "@com.synergy/frontend-backend-dashboard/processes/tryProcess";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { openProcessSettings, processFailed } from "../../../_processes";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../_settings";
import { readTrial } from "./_trial";

/**
 * „Probelauf“: { process, submitId?, choices } with the process as it is
 * being typed. Reads only, nothing is sent or changed.
 */
async function handlePost(req: NextRequest) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const { processes } = await processSettings();
  const trial = readTrial(
    body.process,
    processes.map(({ id }) => id)
  );
  if ("errors" in trial) return refuse(trial.errors);
  try {
    const outcome = await tryProcess(trial.process, {
      submitId: readProjectId(body.submitId),
      choices: readTryChoices(body.choices),
      names: await namesFor(
        [...processes, trial.process],
        [trial.process.blocks]
      ),
    });
    return outcome ? json({ success: true, data: outcome }) : notFound();
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "overview" });
