import { NextRequest } from "next/server";
import {
  canEditTask,
  canTickTask,
  parseTask,
  TASK_STATES,
  type TaskState,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import {
  deleteTask,
  openTask,
  saveTask,
  setTaskState,
} from "@com.synergy/frontend-backend-dashboard/daily/taskStore";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../_submitWrite";
import { refuse } from "../../partners/_prices";
import { openTasks, refuseTask, tellAssignee } from "../_tasks";

type Params = { params: { taskId: string } };

async function open(req: NextRequest, taskId: string) {
  const viewer = await openTasks(req);
  if ("error" in viewer) return viewer;
  const task = isDocumentId(taskId) ? await openTask(viewer, taskId) : null;
  return task ? { viewer, task } : { error: notFound() };
}

const isState = (value: unknown): value is TaskState =>
  typeof value === "string" && Object.keys(TASK_STATES).includes(value);

/** { state }, or everything of the form with its `revision`. */
async function handlePatch(req: NextRequest, { params }: Params) {
  try {
    const gate = await open(req, params.taskId);
    if ("error" in gate) return gate.error;
    const { viewer, task } = gate;
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest("Bitte noch einmal versuchen.");
    if ("state" in body) {
      if (!canTickTask(viewer.ctx, task)) return forbidden();
      if (!isState(body.state)) return badRequest("Bitte neu laden.");
      await setTaskState(task, body.state, viewer.ctx.dbUserId);
      return json({ success: true });
    }
    if (!canEditTask(viewer.ctx, task)) return forbidden();
    const parsed = parseTask(body);
    if ("errors" in parsed) return refuse(parsed.errors);
    const refused = await refuseTask(viewer, parsed.value, {
      submitId: task.submitId ? String(task.submitId) : null,
      assigneeId: task.assigneeId ? String(task.assigneeId) : null,
    });
    if (refused) return refuse(refused);
    const isSaved = await saveTask(task, parsed.value, Number(body.revision));
    if (isSaved && parsed.value.assigneeId !== String(task.assigneeId)) {
      await tellAssignee(viewer, params.taskId, parsed.value);
    }
    return isSaved
      ? json({ success: true })
      : json(
          {
            success: false,
            error:
              "Jemand anderer hat diese Aufgabe gerade geändert. Bitte neu laden.",
          },
          409
        );
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  try {
    const gate = await open(req, params.taskId);
    if ("error" in gate) return gate.error;
    if (!canEditTask(gate.viewer.ctx, gate.task)) return forbidden();
    await deleteTask(params.taskId);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const PATCH = companyRoute(handlePatch);
export const DELETE = companyRoute(handleDelete);
