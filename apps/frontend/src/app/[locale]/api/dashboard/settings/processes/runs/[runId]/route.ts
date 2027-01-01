import { NextRequest } from "next/server";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { openRun } from "@com.synergy/frontend-backend-dashboard/processes/control";
import { companyRoute } from "../../../../_company";
import {
  changeRun,
  isRunDeed,
  openProcessSettings,
  processFailed,
} from "../../../../_processes";
import { badRequest, notFound, readJsonBody } from "../../../../_submitWrite";

/**
 * { do: … } for a run that belongs to no project. The others are changed in
 * their project, where the rights for it are checked.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { runId: string } }
) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.runId)) return notFound();
  const body = await readJsonBody(req);
  const deed = isObject(body) ? body.do : null;
  if (!isRunDeed(deed)) return badRequest();
  try {
    return await changeRun(await openRun(params.runId, null), deed, gate.ctx);
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = companyRoute(handlePost);
