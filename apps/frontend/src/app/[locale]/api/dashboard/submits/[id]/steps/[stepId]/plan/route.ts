import { NextRequest } from "next/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  mayBeAssignee,
  STAFF_RIGHTS,
} from "@com.synergy/frontend-backend-dashboard/access";
import { announce } from "@com.synergy/frontend-backend-dashboard/daily/notify";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import { parseStepPlan } from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { json } from "../../../../../_auth";
import { findCustomerId } from "../../../../../_memberAccounts";
import {
  answerWithStep,
  NO_TASK_EDIT_RIGHT,
  openStepTasks,
  StepTaskGate,
} from "../../../../../_stepTasks";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";
import { membersWithRights } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { projectRoute } from "../../../../../_company";

type Params = { params: { id: string; stepId: string } };

/** Who may be responsible for this step: the office and who takes part. */
async function peopleFor(
  gate: StepTaskGate
): Promise<{ _id: string; name: string }[]> {
  const memberIds = (gate.step.members ?? [])
    .map((member) => toObjectIdString(member.userUid))
    .filter((id): id is string => !!id);
  const [customerId, office] = await Promise.all([
    findCustomerId(gate.submit.emailAddress),
    membersWithRights(STAFF_RIGHTS),
  ]);
  const rightsOf = new Map(
    office.map((member) => [member.userId, member.accessRights])
  );
  const users = await User.find(
    { _id: { $in: [...memberIds, ...Array.from(rightsOf.keys())] } },
    "firstName lastName emailAddress"
  ).lean<
    {
      _id: unknown;
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string | null;
    }[]
  >();
  return users
    .filter((user) =>
      mayBeAssignee(
        {
          id: String(user._id),
          accessRights: rightsOf.get(String(user._id)),
        },
        gate.step,
        customerId
      )
    )
    .map((user) => ({ _id: String(user._id), name: personLabel(user) }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** The people to choose from, for who may change it. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openStepTasks(req, params);
  if ("error" in gate) return gate.error;
  if (!gate.mayEdit) return forbidden(NO_TASK_EDIT_RIGHT);
  try {
    return json({ success: true, data: { people: await peopleFor(gate) } });
  } catch (error) {
    return failed(error);
  }
}

/** Date and responsible person of a step: { dueDate?, assigneeId? }. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openStepTasks(req, params);
  if ("error" in gate) return gate.error;
  if (!gate.mayEdit) return forbidden(NO_TASK_EDIT_RIGHT);
  try {
    const plan = parseStepPlan(await readJsonBody(req));
    if ("error" in plan) return badRequest(plan.error);
    const { assigneeId } = plan.value;
    if (assigneeId) {
      const people = await peopleFor(gate);
      if (!people.some((person) => person._id === assigneeId)) {
        return badRequest(
          "Zuständig sein können das Büro und wer bei diesem Schritt dabei ist."
        );
      }
    }
    if (Object.keys(plan.value).length) {
      const before = await Step.findOneAndUpdate(gate.filter, {
        $set: plan.value,
      }).lean<{ title?: string; assigneeId?: unknown }>();
      if (
        before &&
        assigneeId &&
        assigneeId !== gate.ctx.dbUserId &&
        assigneeId !== String(before.assigneeId)
      ) {
        await announce({
          to: [assigneeId],
          notices: [
            {
              occasion: "taskAssigned",
              text: `Für Sie: ${before.title?.trim() || "ein Schritt"}`,
              path: `/dashboard/submits/${params.id}/steps/${params.stepId}/general`,
              submitId: params.id,
              key: `assignee:${params.stepId}`,
            },
          ],
        }).catch((error) => console.error("STEP_NOT_TOLD", error));
      }
    }
    return answerWithStep(gate);
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const PUT = projectRoute(handlePut);
