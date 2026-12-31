import { NextRequest } from "next/server";
import { parseAcceptance } from "@com.synergy/frontend-backend-dashboard/documents/acceptance";
import {
  deleteAcceptance,
  saveAcceptance,
} from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";
import { projectRoute } from "../../../../../_company";
import { refuse } from "../../../../../partners/_prices";
import {
  answerWithSignatures,
  changedMeanwhile,
  openAcceptance,
} from "../../_signatures";

type Params = { params: { id: string; acceptanceId: string } };

const SIGNED = "Das ist schon unterschrieben und bleibt, wie es ist.";

/** { revision, … } */
async function handlePut(req: NextRequest, { params }: Params) {
  const opened = await openAcceptance(req, params);
  if ("error" in opened) return opened.error;
  const { gate, acceptance } = opened;
  if (!acceptance) return badRequest();
  if (acceptance.signedAt) return changedMeanwhile(SIGNED);
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  if (body.revision !== acceptance.revision) return changedMeanwhile();
  const parsed = parseAcceptance(body, gate.submitId);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    return (await saveAcceptance(acceptance, parsed.value))
      ? await answerWithSignatures(gate, { acceptanceId: acceptance._id })
      : changedMeanwhile();
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  const opened = await openAcceptance(req, params);
  if ("error" in opened) return opened.error;
  const { gate, acceptance } = opened;
  if (!acceptance) return badRequest();
  if (acceptance.signedAt) return changedMeanwhile(SIGNED);
  if (!gate.mayManage && acceptance.createdBy !== gate.ctx.dbUserId) {
    return forbidden("Löschen kann das nur das Büro oder wer es angelegt hat.");
  }
  try {
    return (await deleteAcceptance(acceptance))
      ? await answerWithSignatures(gate)
      : changedMeanwhile();
  } catch (error) {
    return failed(error);
  }
}

export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
