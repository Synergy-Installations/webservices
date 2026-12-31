import { NextRequest } from "next/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  type AccessContext,
  canReadContent,
  canReadSubmit,
  canSeeStepTasks,
  isOfficeStaff,
  isSubmitOwner,
  MemberAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  byDueDate,
  doneStepIds,
  OrderedStep,
} from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import {
  countTasks,
  StepTask,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import type { MyStep } from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { getClerkEmailAddresses, json, requireUser } from "../../_auth";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { requireFeature } from "../../_features";
import { listFromOtherCompanies } from "../../_ownProjects";
import { failed } from "../../_submitWrite";
import { companyRoute } from "../../_company";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";

type AssignedStep = OrderedStep & {
  title?: string;
  dueDate?: string | null;
  visibility?: string;
  members?: MemberAccessShape[];
  tasks?: StepTask[];
};

/**
 * „Meine Aufgaben“: the open steps the user is responsible for, in every
 * Anfrage they may read. Most urgent first.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("stepTasks");
  if (off) return off;
  const { ctx } = gate;

  let emailAddresses: Promise<string[]> | null = null;
  const getEmailAddresses = () =>
    (emailAddresses ??= getClerkEmailAddresses(ctx.userId));
  try {
    const [own, elsewhere] = await Promise.all([
      stepsOf(ctx, getEmailAddresses),
      listFromOtherCompanies(ctx, getEmailAddresses, async (guest) =>
        (await isFeatureOn("stepTasks"))
          ? stepsOf(guest, getEmailAddresses)
          : []
      ),
    ]);
    return json({
      success: true,
      data: { steps: [...own, ...elsewhere].sort(byDueDate) },
    });
  } catch (error) {
    return failed(error);
  }
}

/** In the company of the frame. */
async function stepsOf(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>
): Promise<MyStep[]> {
  const steps = await Step.find(
    { assigneeId: ctx.dbUserId },
    "title submitId order dueDate visibility members tasks"
  ).lean<AssignedStep[]>();
  const submitIds = Array.from(
    new Set(steps.map((step) => String(step.submitId)))
  );
  if (!submitIds.length) return [];

  const [submits, allSteps] = await Promise.all([
    Submit.find(
      { _id: { $in: submitIds } },
      `${SUBMIT_HEADING_FIELDS} currentStepId emailAddress visibility members`
    ).lean<
      (SubmitAccessShape & {
        _id: unknown;
        currentStepId?: unknown;
        title?: string;
        data?: unknown;
        manual?: unknown;
      })[]
    >(),
    Step.find({ submitId: { $in: submitIds } }, "submitId order").lean<
      OrderedStep[]
    >(),
  ]);
  const submitById = new Map(submits.map((s) => [String(s._id), s]));
  const done = doneStepIds(
    allSteps,
    new Map(
      submits.map((submit) => [
        String(submit._id),
        submit.currentStepId ? String(submit.currentStepId) : null,
      ])
    )
  );

  const mine: MyStep[] = [];
  for (const step of steps) {
    const id = String(step._id);
    const submit = submitById.get(String(step.submitId));
    if (!submit || done.has(id)) continue;
    const isCustomer = isOfficeStaff(ctx)
      ? false
      : await isSubmitOwner(submit, getEmailAddresses);
    if (
      !canSeeStepTasks(ctx, step, isCustomer) ||
      !(await canReadContent(ctx, step, "steps", () =>
        canReadSubmit(ctx, submit, getEmailAddresses)
      ))
    ) {
      continue;
    }
    const { done: ticked, total } = countTasks(step.tasks);
    mine.push({
      _id: id,
      submitId: String(step.submitId),
      projectName: submitHeading(submit),
      title: step.title?.trim() || say("Schritt ohne Titel"),
      dueDate: step.dueDate ?? null,
      tasks: { done: ticked, total },
    });
  }
  return mine;
}

export const GET = companyRoute(handleGet);
