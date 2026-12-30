import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { StoredMember } from "@com.synergy/frontend-backend-dashboard/submitInput";
import type { ApplyStepTemplatesResult } from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  buildStepTemplate,
  StepKey,
  TEMPLATE_STEP_STATUS,
  TemplateStep,
} from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  planTemplateSteps,
  submitScopeOf,
  templateStepsForNewSubmit,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { recordAudit, setWithAudit } from "./_audit";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/**
 * Creates the chosen steps of the Vorlage that the Anfrage does not have yet
 * (see planTemplateSteps), with the visibility and members of a step made
 * by hand (`access`). If the Anfrage has no current step yet, the first new
 * step becomes current. With an `actor` (a login), the new steps and the
 * current step go into the Änderungsprotokoll; without one (the funnel),
 * nothing is logged, like the new Anfrage itself.
 */
export async function createTemplateSteps(input: {
  submitId: string;
  /** The Vorlage of this Anfrage (buildStepTemplate), all its steps. */
  template: readonly TemplateStep[];
  stepKeys: readonly StepKey[];
  access: { visibility: "public" | "private"; members: StoredMember[] };
  actor: Actor | null;
}): Promise<ApplyStepTemplatesResult> {
  const { submitId, template, stepKeys, access, actor } = input;
  const existing = await Step.find({ submitId }, "title order")
    .sort({ order: 1, _id: 1 })
    .lean<{ title?: string; order?: number }[]>();
  const planned = planTemplateSteps(template, stepKeys, existing);
  if (!planned.length) return { created: [], currentStepId: null };

  const steps = await Step.insertMany(
    planned.map((step) => ({
      ...step,
      status: { ...TEMPLATE_STEP_STATUS },
      ...access,
      submitId,
    }))
  );
  const created = steps.map((step: { _id: unknown; title?: unknown }) => ({
    _id: String(step._id),
    title: String(step.title ?? ""),
  }));

  if (actor) {
    for (const step of created) {
      await recordAudit(
        actor,
        { entityType: "step", entityId: step._id, submitId },
        "create",
        null,
        access
      );
    }
  }

  // Matches only while no step is current, so a status set meanwhile stays.
  const first = created[0]._id;
  const filter = { _id: submitId, currentStepId: null };
  const update = { currentStepId: first };
  const isSet = actor
    ? await setWithAudit(Submit, filter, update, actor, {
        entityType: "submit",
        entityId: submitId,
        submitId,
      })
    : (await Submit.updateOne(filter, { $set: update })).modifiedCount > 0;

  return { created, currentStepId: isSet ? first : null };
}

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
}): Promise<void> {
  const submitId = String(input.submit._id);
  try {
    const steps = templateStepsForNewSubmit(input.submit);
    if (!steps.length) return;
    await createTemplateSteps({
      submitId,
      template: buildStepTemplate(submitScopeOf(input.submit)),
      stepKeys: steps.map((step) => step.key),
      access: { visibility: "private", members: input.members },
      actor: input.actor,
    });
  } catch (error) {
    console.error("STEP_TEMPLATES_AUTO_APPLY_FAILED", submitId, error);
  }
}
