import { NextRequest } from "next/server";
import { canCreateProjects } from "@com.synergy/frontend-backend-dashboard/access";
import { STEP_TEMPLATES } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import { parseApplyTemplatesInput } from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { json } from "../../../_auth";
import {
  badRequest,
  failed,
  forbidden,
  initialContentAccess,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { createTemplateSteps } from "../../../_stepTemplates";

/** 403 text for who may not use templates in this Anfrage. */
const NO_TEMPLATE_RIGHT =
  "Schritte aus Vorlagen anlegen dürfen nur Admins und wer Projekte anlegen darf.";

/**
 * Creates the steps of the chosen templates ({ templateIds }) that the
 * Anfrage does not have yet; the first becomes current if none is. For
 * admins and "Projekte anlegen" who may write in this Anfrage. The new steps
 * are like a step made by hand: only for their members, the creator takes
 * part. 201 with the new steps, 200 if all were there already.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;

  try {
    if (!canCreateProjects(gate.ctx) || !(await gate.mayWriteSubmit("steps"))) {
      return forbidden(NO_TEMPLATE_RIGHT);
    }

    const input = parseApplyTemplatesInput(
      await readJsonBody(req),
      STEP_TEMPLATES
    );
    if ("error" in input) return badRequest(input.error);

    const access = await initialContentAccess(gate, {}, "steps");
    if ("error" in access) return access.error;

    const result = await createTemplateSteps({
      submitId: gate.submitId,
      templates: input.templates,
      access,
      actor: gate.ctx,
    });
    return json(
      { success: true, data: result },
      result.created.length ? 201 : 200
    );
  } catch (error) {
    return failed(error);
  }
}
