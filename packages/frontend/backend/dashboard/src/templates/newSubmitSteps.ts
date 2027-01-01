/** The steps of a new Anfrage, whoever makes it. Server only. */
import type { AccessContext } from "../auth/access";
import type { StoredMember } from "../auth/submitInput";
import { valuesForTemplate } from "../builder/templateValues";
import type { Service } from "../services/definition";
import { stepsForProject } from "../services/serviceStore";
import { createTemplateSteps } from "./createSteps";
import { buildStepTemplate } from "./stepTemplates";
import type { TemplateStep } from "./templateDefinition";
import { standardOf } from "./templateList";
import {
  normalizeLabel,
  submitScopeOf,
  templateStepsForNewSubmit,
} from "./templateMatching";
import { loadTemplates } from "./templateStore";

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
  /**
   * From a list: there nobody chooses steps, so it gets the proposed ones
   * whatever is known about it, and the one it is at (`at`, its title).
   */
  fromList?: { at: string };
}): Promise<void> {
  const submitId = String(input.submit._id);
  const services = input.services ?? [];
  const submit = { ...input.submit, services };
  const isAt = ({ title }: { title: string }) =>
    !!input.fromList?.at &&
    normalizeLabel(title) === normalizeLabel(input.fromList.at);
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
        steps
          .filter((step) => step.proposed || isAt(step))
          .map(({ key }) => key)
      );
      return;
    }
    const standard = named || standardOf(templates);
    const values = await valuesForTemplate(submit, standard);
    const all = buildStepTemplate(
      { ...submitScopeOf(submit), values },
      standard
    );
    const steps = input.fromList
      ? all.filter((step) => step.proposed || isAt(step))
      : templateStepsForNewSubmit(submit, standard, values);
    const only = services.length === 1 ? [services[0].key] : [];
    await create(
      all.map((step) => ({ ...step, services: only })),
      steps.map((step) => step.key)
    );
  } catch (error) {
    console.error("STEP_TEMPLATES_AUTO_APPLY_FAILED", submitId, error);
  }
}
