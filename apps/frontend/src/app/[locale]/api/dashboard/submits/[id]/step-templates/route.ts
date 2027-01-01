import { NextRequest } from "next/server";
import { canCreateProjects } from "@com.synergy/frontend-backend-dashboard/access";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { valuesForTemplate } from "@com.synergy/frontend-backend-dashboard/builder/templateValues";
import { buildStepTemplate } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  parseTemplateStepsInput,
  submitScopeOf,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { loadTemplates } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { json } from "../../../_auth";
import {
  badRequest,
  failed,
  forbidden,
  initialContentAccess,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { createTemplateSteps } from "../../../_stepTemplates";
import { projectRoute } from "../../../_company";

/** 403 text for who may not use templates in this Anfrage. */
const NO_TEMPLATE_RIGHT =
  "Schritte aus Vorlagen anlegen dürfen nur Admins und wer Projekte anlegen darf.";

/**
 * Creates the chosen steps of a Vorlage ({ templateKey?, stepKeys }) that the
 * Anfrage does not have yet; the first becomes current if none is. Titles and tasks
 * come from the answers of the Anfrage, read here again: the dashboard only
 * says which steps. For
 * admins and "Projekte anlegen" who may write in this Anfrage. The new steps
 * are like a step made by hand: only for their members, the creator takes
 * part. 201 with the new steps, 200 if all were there already.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;

  try {
    if (!canCreateProjects(gate.ctx) || !(await gate.mayWriteSubmit("steps"))) {
      return forbidden(NO_TEMPLATE_RIGHT);
    }

    const input = parseTemplateStepsInput(
      await readJsonBody(req),
      await loadTemplates()
    );
    if ("error" in input) return badRequest(input.error);

    const answers = await Submit.findById(
      gate.submitId,
      "data manual services"
    ).lean<{
      data?: unknown;
      manual?: unknown;
      services?: unknown;
    }>();
    if (!answers) return notFound();

    const access = await initialContentAccess(gate, {}, "steps");
    if ("error" in access) return access.error;

    const values = await valuesForTemplate(
      { ...answers, _id: gate.submitId },
      input.template
    );
    const result = await createTemplateSteps({
      submitId: gate.submitId,
      template: buildStepTemplate(
        { ...submitScopeOf(answers), values },
        input.template
      ),
      stepKeys: input.stepKeys,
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

export const POST = projectRoute(handlePost);
