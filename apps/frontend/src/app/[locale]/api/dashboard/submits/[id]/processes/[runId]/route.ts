import { NextRequest } from "next/server";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { openRun } from "@com.synergy/frontend-backend-dashboard/processes/control";
import { projectRoute } from "../../../../_company";
import {
  changeRun,
  isRunDeed,
  openProcessesToManage,
  processFailed,
} from "../../../../_processes";
import { badRequest, readJsonBody } from "../../../../_submitWrite";

/** { do: "go" | "skip" | "pause" | "resume" | "stop" | "yes" | "no" } */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; runId: string } }
) {
  const gate = await openProcessesToManage(req, params.id, [params.runId]);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const deed = isObject(body) ? body.do : null;
  if (!isRunDeed(deed)) return badRequest();
  try {
    return await changeRun(
      await openRun(params.runId, gate.submitId),
      deed,
      gate.ctx
    );
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = projectRoute(handlePost);
