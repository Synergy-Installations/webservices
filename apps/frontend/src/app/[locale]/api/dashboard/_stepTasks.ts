import { NextRequest } from "next/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  canEditStepTasks,
  canReadContent,
  canReadSubmit,
  canSeeStepTasks,
  ContentAccessShape,
  isOfficeStaff,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { StepTask } from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { json } from "./_auth";
import { requireFeature } from "./_features";
import { stepForUser } from "./_stepView";
import {
  forbidden,
  notFound,
  openSubmitForWrite,
  SubmitWriteGate,
} from "./_submitWrite";

export const NO_TASK_EDIT_RIGHT =
  "Aufgaben, Frist und Zuständige ändern dürfen nur Personen mit dem Recht „Bearbeiten“ bei diesem Schritt.";

type OpenedStep = ContentAccessShape & {
  _id: unknown;
  description?: unknown;
  tasks?: StepTask[];
};

export interface StepTaskGate extends SubmitWriteGate {
  stepId: string;
  step: OpenedStep;
  /** Only this step of this Anfrage. */
  filter: { _id: string; submitId: string };
  mayEdit: boolean;
}

/**
 * Opens a step for its tasks: logged in, function on, the step belongs to
 * the Anfrage of the URL, and the user may see its tasks (never the
 * customer).
 */
export async function openStepTasks(
  req: NextRequest,
  params: { id: string; stepId: string }
): Promise<StepTaskGate | { error: Response }> {
  const gate = await openSubmitForWrite(req, params.id, [params.stepId]);
  if ("error" in gate) return gate;
  const off = await requireFeature("stepTasks");
  if (off) return { error: off };

  const filter = { _id: params.stepId, submitId: gate.submitId };
  const step = await Step.findOne(
    filter,
    "visibility members description tasks"
  ).lean<OpenedStep>();
  if (!step) return { error: notFound() };
  const mayRead = await canReadContent(gate.ctx, step, "steps", () =>
    canReadSubmit(gate.ctx, gate.submit, gate.getEmailAddresses)
  );
  const isCustomer = isOfficeStaff(gate.ctx)
    ? false
    : await isSubmitOwner(gate.submit, gate.getEmailAddresses);
  if (!mayRead || !canSeeStepTasks(gate.ctx, step, isCustomer)) {
    return { error: forbidden() };
  }
  return {
    ...gate,
    stepId: params.stepId,
    step,
    filter,
    mayEdit: canEditStepTasks(gate.ctx, step, isCustomer),
  };
}

/** The step after the change, as this user may see it. */
export async function answerWithStep(
  gate: StepTaskGate,
  status = 200
): Promise<Response> {
  const step = await Step.findOne(gate.filter).lean();
  if (!step) return notFound();
  return json(
    { success: true, data: { step: await stepForUser(gate, step) } },
    status
  );
}
