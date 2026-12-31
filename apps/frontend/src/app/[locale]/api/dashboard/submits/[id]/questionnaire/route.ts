import { NextRequest } from "next/server";
import {
  getSubmitUpdateRights,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import { loadVersion } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import {
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
} from "../../../_submitWrite";

type Params = { params: { id: string } };

/**
 * The questions an Anfrage from an own questionnaire was made with, to change
 * the answers later. Only for who may change the Anfrage.
 */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const isOwner =
      !gate.ctx.isAdmin &&
      (await isSubmitOwner(gate.submit, gate.getEmailAddresses));
    const rights = getSubmitUpdateRights(gate.ctx, gate.submit, isOwner);
    if (!Object.values(rights).some(Boolean)) return forbidden();
    const submit = await Submit.findById(params.id, "questionnaire").lean<{
      questionnaire?: { id: string; version: number } | null;
    }>();
    const used = submit?.questionnaire;
    const definition = used && (await loadVersion(used.id, used.version));
    return definition ? json({ success: true, data: definition }) : notFound();
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
