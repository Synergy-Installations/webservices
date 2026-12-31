import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { valuesForTemplate } from "@com.synergy/frontend-backend-dashboard/builder/templateValues";
import type { StoredMember } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { buildStepTemplate } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  submitScopeOf,
  templateStepsForNewSubmit,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { createTemplateSteps } from "@com.synergy/frontend-backend-dashboard/templates/createSteps";
import { standardOf } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import { loadTemplates } from "@com.synergy/frontend-backend-dashboard/templates/templateStore";

export { createTemplateSteps };

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/**
 * The steps of a new Anfrage: those its Vorlage proposes
 * (templateStepsForNewSubmit). Whoever entered it by hand takes part in them
 * (`members`, `actor`); in one from the funnel nobody does yet. Never fails
 * the request: the Anfrage exists either way, so a problem is only logged.
 */
export async function autoApplyStepTemplates(input: {
  submit: { _id: unknown; data?: unknown; manual?: unknown };
  members: StoredMember[];
  actor: Actor | null;
  /** Key of the Vorlage; missing or gone: the standard one. */
  template?: string;
}): Promise<void> {
  const submitId = String(input.submit._id);
  try {
    const templates = await loadTemplates();
    const standard =
      (input.template && templates.find(({ key }) => key === input.template)) ||
      standardOf(templates);
    const values = await valuesForTemplate(input.submit, standard);
    const steps = templateStepsForNewSubmit(input.submit, standard, values);
    if (!steps.length) return;
    await createTemplateSteps({
      submitId,
      template: buildStepTemplate(
        { ...submitScopeOf(input.submit), values },
        standard
      ),
      stepKeys: steps.map((step) => step.key),
      access: { visibility: "private", members: input.members },
      actor: input.actor,
    });
  } catch (error) {
    console.error("STEP_TEMPLATES_AUTO_APPLY_FAILED", submitId, error);
  }
}
