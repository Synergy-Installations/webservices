import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import type { StoredMember } from "@com.synergy/frontend-backend-dashboard/submitInput";
import type { ApplyStepTemplatesResult } from "@com.synergy/frontend-backend-dashboard/stepApi";
import {
  AUTO_APPLY_STEP_TEMPLATE,
  StepTemplate,
  TEMPLATE_STEP_STATUS,
} from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  pickTemplateForSubmit,
  planTemplateSteps,
  templateServiceKeysOf,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { recordAudit, setWithAudit } from "./_audit";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/**
 * Creates the steps of these templates that the Anfrage does not have yet
 * (see planTemplateSteps), with the visibility and members of a step made
 * by hand (`access`). If the Anfrage has no current step yet, the first new
 * step becomes current. With an `actor` (a login), the new steps and the
 * current step go into the Änderungsprotokoll; without one (the funnel),
 * nothing is logged, like the new Anfrage itself.
 */
export async function createTemplateSteps(input: {
  submitId: string;
  templates: readonly StepTemplate[];
  access: { visibility: "public" | "private"; members: StoredMember[] };
  actor: Actor | null;
}): Promise<ApplyStepTemplatesResult> {
  const { submitId, templates, access, actor } = input;
  const existing = await Step.find({ submitId }, "title order")
    .sort({ order: 1 })
    .lean<{ title?: string; order?: number }[]>();
  const planned = planTemplateSteps(templates, existing);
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
 * New Anfrage from the funnel: the steps of the template that fits it best
 * (else the default template), while AUTO_APPLY_STEP_TEMPLATE is on. Never
 * fails the funnel: a problem is only logged.
 */
export async function autoApplyStepTemplate(
  submitId: string,
  data: unknown
): Promise<void> {
  if (!AUTO_APPLY_STEP_TEMPLATE) return;
  try {
    const template = pickTemplateForSubmit(templateServiceKeysOf({ data }));
    if (!template) return;
    await createTemplateSteps({
      submitId,
      templates: [template],
      access: { visibility: "private", members: [] },
      actor: null,
    });
  } catch (error) {
    console.error("STEP_TEMPLATE_AUTO_APPLY_FAILED", submitId, error);
  }
}
