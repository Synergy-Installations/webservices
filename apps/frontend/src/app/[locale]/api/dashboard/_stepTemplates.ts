import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { valuesForTemplate } from "@com.synergy/frontend-backend-dashboard/builder/templateValues";
import type { StoredMember } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { buildStepTemplate } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  submitScopeOf,
  templateStepsForNewSubmit,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { stepsForProject } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { createTemplateSteps } from "@com.synergy/frontend-backend-dashboard/templates/createSteps";
import type { TemplateStep } from "@com.synergy/frontend-backend-dashboard/templates/templateDefinition";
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
  /** „Leistungen“ it is about: then their Vorlagen count. */
  services?: readonly Service[];
}): Promise<void> {
  const submitId = String(input.submit._id);
  const services = input.services ?? [];
  const submit = { ...input.submit, services };
  const create = (
    template: readonly (TemplateStep & { services?: readonly string[] })[],
    stepKeys: string[]
  ) =>
    stepKeys.length
      ? createTemplateSteps({
          submitId,
          template,
          stepKeys,
          access: { visibility: "private", members: input.members },
          actor: input.actor,
        })
      : null;
  try {
    const templates = await loadTemplates();
    const named =
      input.template && templates.find(({ key }) => key === input.template);
    // Only the standard Vorlage: as without „Leistungen“.
    const isStandard =
      services.length === 1 && services[0].templates.every(({ key }) => !key);
    if (services.length && !named && !isStandard) {
      const steps = await stepsForProject(submit, services);
      await create(
        steps,
        steps.filter(({ proposed }) => proposed).map(({ key }) => key)
      );
      return;
    }
    const standard = named || standardOf(templates);
    const values = await valuesForTemplate(submit, standard);
    const steps = templateStepsForNewSubmit(submit, standard, values);
    const only = services.length === 1 ? [services[0].key] : [];
    await create(
      buildStepTemplate({ ...submitScopeOf(submit), values }, standard).map(
        (step) => ({ ...step, services: only })
      ),
      steps.map((step) => step.key)
    );
  } catch (error) {
    console.error("STEP_TEMPLATES_AUTO_APPLY_FAILED", submitId, error);
  }
}
