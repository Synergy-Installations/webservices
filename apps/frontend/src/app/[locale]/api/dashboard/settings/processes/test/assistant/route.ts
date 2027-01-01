import { NextRequest } from "next/server";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { actWords } from "@com.synergy/frontend-backend-dashboard/processes/acts";
import { tryAssistantBlock } from "@com.synergy/frontend-backend-dashboard/processes/assistantBlock";
import { processSettings } from "@com.synergy/frontend-backend-dashboard/processes/settings";
import { findBlock } from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { json } from "../../../../_auth";
import { companyRoute } from "../../../../_company";
import { requireFeature } from "../../../../_features";
import { openProcessSettings, processFailed } from "../../../../_processes";
import { badRequest, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../_settings";
import { readTrial } from "../_trial";

export const maxDuration = 60;

/**
 * { process, submitId, blockId }: lets Claude think about one block for real.
 * It costs, and counts to every limit, but what Claude wants to do is only
 * listed.
 */
async function handlePost(req: NextRequest) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("processAssistant");
  if (off) return off;
  const body = await readJsonBody(req);
  if (!isObject(body) || !isDocumentId(body.submitId)) return badRequest();
  const settings = await processSettings();
  const trial = readTrial(
    body.process,
    settings.processes.map(({ id }) => id)
  );
  if ("errors" in trial) return refuse(trial.errors);
  const block = findBlock(trial.process.blocks, String(body.blockId));
  if (block?.kind !== "assistant") return badRequest();
  try {
    const answer = await tryAssistantBlock(body.submitId, block, {
      settings,
      now: () => new Date(),
      until: Date.now() + 15_000,
    });
    return json({
      success: true,
      data: {
        // In dollars.
        cost: answer.cost / 1000,
        ...(answer.kind === "done"
          ? {
              result: answer.result,
              why: answer.why,
              wanted: answer.wanted.map(({ act, why, verdict }) => ({
                words: actWords(act, say),
                text:
                  act.kind === "summary"
                    ? act.text
                    : act.kind === "write"
                      ? act.body
                      : "",
                why,
                isCard: verdict === "card",
              })),
              problem: "",
            }
          : { result: "", why: "", wanted: [], problem: answer.text }),
      },
    });
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "ai" });
