import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  AccessContext,
  canSeeStepTasks,
  isOfficeStaff,
  isSubmitOwner,
  MemberAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  sortTasks,
  stepForViewer,
  StepTask,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

/** Who gets to see the steps (a SubmitWriteGate fits). */
export interface StepViewer {
  ctx: AccessContext;
  submit: Pick<SubmitAccessShape, "emailAddress">;
  /** Lazy: only looked up when it matters. */
  getEmailAddresses: () => Promise<string[]>;
}

interface PlainStep {
  members?: MemberAccessShape[];
  tasks?: StepTask[];
  assigneeId?: unknown;
}

const toPlain = (step: any): PlainStep =>
  typeof step?.toJSON === "function" ? step.toJSON() : step;

/** Full names, without e-mail addresses. */
export async function namesOf(
  ids: Iterable<string>
): Promise<Map<string, string>> {
  const wanted = Array.from(ids);
  if (!wanted.length) return new Map();
  const users = await User.find(
    { _id: { $in: wanted } },
    "firstName lastName"
  ).lean<
    { _id: unknown; firstName?: string | null; lastName?: string | null }[]
  >();
  return new Map(
    users.map((user) => [
      String(user._id),
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
        say("Ohne Namen"),
    ])
  );
}

/**
 * Steps as they leave the server. Every answer with steps goes through here:
 * tasks, date and responsible person only for who may see them
 * (`canSeeStepTasks`), never for the customer, and for nobody while the
 * function is switched off.
 */
export async function stepsForUser(
  { ctx, submit, getEmailAddresses }: StepViewer,
  steps: readonly unknown[]
): Promise<Record<string, unknown>[]> {
  const plain = steps.map(toPlain);
  if (!plain.length || !(await isFeatureOn("stepTasks"))) {
    return plain.map((step) => stepForViewer(step, false) as any);
  }
  const isCustomer = isOfficeStaff(ctx)
    ? false
    : await isSubmitOwner(submit, getEmailAddresses);
  const seen = plain.map((step) => ({
    step,
    sees: canSeeStepTasks(ctx, step, isCustomer),
  }));

  const people = new Set<string>();
  for (const { step, sees } of seen) {
    if (!sees) continue;
    if (step.assigneeId) people.add(String(step.assigneeId));
    for (const task of step.tasks ?? []) {
      if (task.doneBy) people.add(task.doneBy);
    }
  }
  const names = await namesOf(people);

  return seen.map(({ step, sees }) => {
    if (!sees) return stepForViewer(step, false) as any;
    return {
      ...stepForViewer(step, true),
      tasks: sortTasks(step.tasks).map((task) => ({
        ...task,
        doneByName: task.doneBy ? (names.get(task.doneBy) ?? null) : null,
      })),
      assigneeName: step.assigneeId
        ? (names.get(String(step.assigneeId)) ?? null)
        : null,
    };
  });
}

/** One step, see `stepsForUser`. */
export async function stepForUser(
  viewer: StepViewer,
  step: unknown
): Promise<Record<string, unknown>> {
  return (await stepsForUser(viewer, [step]))[0];
}
