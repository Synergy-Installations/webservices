import { randomUUID } from "node:crypto";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import type { AccessContext } from "../auth/access";
import type { StoredMember } from "../auth/submitInput";
import type { ApplyStepTemplatesResult } from "../store/slices/api/step";
import { newTasks } from "../orders/stepTasks";
import { isFeatureOn } from "../platform/featureStore";
import { TEMPLATE_STEP_STATUS, TemplateStep } from "./stepTemplates";
import { planTemplateSteps, templateStepKey } from "./templateMatching";
import { recordAudit, setWithAudit } from "../platform/auditStore";

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/**
 * Server only.
 *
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
  template: readonly (TemplateStep & { services?: readonly string[] })[];
  stepKeys: readonly string[];
  access: { visibility: "public" | "private"; members: StoredMember[] };
  actor: Actor | null;
}): Promise<ApplyStepTemplatesResult> {
  const { submitId, template, stepKeys, access, actor } = input;
  const existing = await Step.find({ submitId }, "title order templateKey")
    .sort({ order: 1, _id: 1 })
    .lean<{ title?: string; order?: number; templateKey?: string }[]>();
  const planned = planTemplateSteps(template, stepKeys, existing, {
    asTasks: await isFeatureOn("stepTasks"),
  });
  if (!planned.length) return { created: [], currentStepId: null };

  const keys = existing.map((step) => step.templateKey);
  const created: { _id: string; title: string }[] = [];
  for (const { tasks, ...step } of planned) {
    const _id = await createOnce({
      ...step,
      ...(tasks ? { tasks: newTasks(tasks, randomUUID) } : {}),
      status: { ...TEMPLATE_STEP_STATUS },
      ...access,
      submitId,
      templateKey: templateStepKey(step.title, keys),
    });
    // Null: a second click at the same moment has made it already.
    if (_id) created.push({ _id, title: step.title });
  }
  if (!created.length) return { created: [], currentStepId: null };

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
 * One step of a Vorlage, unless the Anfrage has it already (`templateKey` is
 * unique per Anfrage, see db/models/step.ts). Returns its id if it is new.
 */
async function createOnce(step: {
  submitId: string;
  templateKey: string;
  [field: string]: unknown;
}): Promise<string | null> {
  const { submitId, templateKey, ...fields } = step;
  try {
    const { upsertedId } = await Step.updateOne(
      { submitId, templateKey },
      { $setOnInsert: { ...fields, createdAt: new Date() } },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    return upsertedId ? String(upsertedId) : null;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return null;
    throw error;
  }
}
