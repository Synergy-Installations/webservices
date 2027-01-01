import { NextRequest } from "next/server";
import { isPaperKind } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { openDraft } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import {
  paperServices,
  prefillPaper,
} from "@com.synergy/frontend-backend-dashboard/documents/prefill";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { NO_ORDER_RIGHT } from "../../../_order";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";
import {
  answerWithPaper,
  answerWithPapers,
  loadProject,
  openPapers,
} from "./_papers";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

/** Which papers there are; Monteure only learn of released ones. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openPapers(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithPapers(gate);
  } catch (error) {
    return failed(error);
  }
}

/** { kind }: opens the draft, or starts one with what the project knows. */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openPapers(req, params.id);
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  try {
    const body = await readJsonBody(req);
    if (!isObject(body) || !isPaperKind(body.kind)) return badRequest();
    const project = await loadProject(gate.submitId);
    if (!project) return notFound();
    const paperId = await openDraft({
      submitId: gate.submitId,
      kind: body.kind,
      values: prefillPaper(body.kind, project.facts),
      services: paperServices(project.facts),
      by: personAuthor(gate.ctx),
    });
    return await answerWithPaper(gate, paperId, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
