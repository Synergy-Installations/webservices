import { NextRequest } from "next/server";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { openRun } from "@com.synergy/frontend-backend-dashboard/processes/control";
import { oneRunView } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { undoDeed } from "@com.synergy/frontend-backend-dashboard/processes/undo";
import { json } from "../../../../../_auth";
import { projectRoute } from "../../../../../_company";
import {
  noteRunChange,
  openProcessesToManage,
  processFailed,
} from "../../../../../_processes";
import { badRequest, readJsonBody } from "../../../../../_submitWrite";

/** { blockId, key }: takes back one thing the „Ablauf“ has done. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; runId: string } }
) {
  const gate = await openProcessesToManage(req, params.id, [params.runId]);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const blockId = isObject(body) ? body.blockId : null;
  const key = isObject(body) ? body.key : null;
  if (typeof blockId !== "string" || typeof key !== "string") {
    return badRequest();
  }
  try {
    const run = await openRun(params.runId, gate.submitId);
    await undoDeed(
      { submitId: gate.submitId, runId: params.runId },
      blockId,
      key,
      gate.ctx
    );
    await noteRunChange(gate.ctx, run, "Zurückgenommen");
    return json({ success: true, data: { run: await oneRunView(run) } });
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = projectRoute(handlePost);
