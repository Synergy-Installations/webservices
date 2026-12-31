import { NextRequest } from "next/server";
import { deleteValues } from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import { parseOrderPhoto } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import {
  askForRemoval,
  pathsOf,
} from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import {
  parseTaskInput,
  swapTasks,
  TASK_LIMITS,
  tickUpdate,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import {
  answerWithStep,
  NO_TASK_EDIT_RIGHT,
  openStepTasks,
} from "../../../../../../_stepTasks";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../../../../../_submitWrite";
import { projectRoute } from "../../../../../../_company";

type Params = { params: { id: string; stepId: string; taskId: string } };

/**
 * One change to one task, by what is in the body:
 * - { done } ticks it or takes the tick away,
 * - { photo } hangs an uploaded photo on it, { removePhoto: filePath } takes
 *   one off — both like ticking for everybody who sees the task;
 * - { title, needsPhoto } or { move: "up" | "down" } need „Bearbeiten“.
 * Only this task is written, so nobody's tick gets lost.
 */
async function handlePatch(req: NextRequest, { params }: Params) {
  const gate = await openStepTasks(req, params);
  if ("error" in gate) return gate.error;
  const task = gate.step.tasks?.find((entry) => entry.id === params.taskId);
  if (!task) return notFound();
  const filter = { ...gate.filter, "tasks.id": task.id };

  try {
    const body = ((await readJsonBody(req)) ?? {}) as Record<string, unknown>;

    if (typeof body.done === "boolean") {
      await Step.updateOne(filter, {
        $set: tickUpdate(body.done, gate.ctx.dbUserId, new Date()),
      });
      if (body.done && !task.done) {
        await emitEvent("taskDone", {
          submitId: gate.submitId,
          byUserId: gate.ctx.dbUserId,
          stepId: gate.stepId,
          taskId: task.id,
        });
      }
      return answerWithStep(gate);
    }

    if ("photo" in body) {
      const photo = parseOrderPhoto(body.photo, gate.submitId);
      if (!photo) return badRequest("Bitte ein Foto wählen.");
      if ((task.photos ?? []).length >= TASK_LIMITS.photos) {
        return badRequest(`Höchstens ${TASK_LIMITS.photos} Fotos je Aufgabe.`);
      }
      await Step.updateOne(filter, {
        $push: { "tasks.$.photos": photo },
      });
      return answerWithStep(gate);
    }

    if (typeof body.removePhoto === "string") {
      await askForRemoval(
        pathsOf(task.photos).filter((path) => path === body.removePhoto)
      );
      await Step.updateOne(filter, {
        $pull: { "tasks.$.photos": { filePath: body.removePhoto } },
      });
      return answerWithStep(gate);
    }

    if (!gate.mayEdit) return forbidden(NO_TASK_EDIT_RIGHT);

    if (body.move === "up" || body.move === "down") {
      const places = swapTasks(gate.step.tasks ?? [], task.id, body.move);
      if (!places) return answerWithStep(gate);
      const [a, b] = places;
      await Step.updateOne(
        gate.filter,
        { $set: { "tasks.$[a].order": a.order, "tasks.$[b].order": b.order } },
        { arrayFilters: [{ "a.id": a.id }, { "b.id": b.id }] }
      );
      return answerWithStep(gate);
    }

    const input = parseTaskInput(body);
    if ("error" in input) return badRequest(input.error);
    await Step.updateOne(filter, {
      $set: {
        "tasks.$.title": input.title,
        "tasks.$.needsPhoto": input.needsPhoto,
      },
    });
    return answerWithStep(gate);
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openStepTasks(req, params);
  if ("error" in gate) return gate.error;
  if (!gate.mayEdit) return forbidden(NO_TASK_EDIT_RIGHT);
  try {
    const task = gate.step.tasks?.find(({ id }) => id === params.taskId);
    await askForRemoval(pathsOf(task?.photos));
    await Step.updateOne(gate.filter, {
      $pull: { tasks: { id: params.taskId } },
    });
    if (task) {
      await deleteValues("task", [params.taskId]);
    }
    return answerWithStep(gate);
  } catch (error) {
    return failed(error);
  }
}

export const PATCH = projectRoute(handlePatch);
export const DELETE = projectRoute(handleDelete);
