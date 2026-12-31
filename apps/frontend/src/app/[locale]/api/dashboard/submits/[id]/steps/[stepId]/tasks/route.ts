import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  newTask,
  newTasks,
  parseTaskInput,
  sortTasks,
  TASK_LIMITS,
  tasksFromDescription,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import {
  answerWithStep,
  NO_TASK_EDIT_RIGHT,
  openStepTasks,
} from "../../../../../_stepTasks";
import {
  badRequest,
  failed,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";
import { projectRoute } from "../../../../../_company";

const TOO_MANY = `Höchstens ${TASK_LIMITS.tasks} Aufgaben je Schritt.`;

/**
 * A new task ({ title, needsPhoto }) at the end of the list, or with
 * { fromDescription: true } the bullet lists in the text of the step as
 * tasks; other text stays.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; stepId: string } }
) {
  const gate = await openStepTasks(req, params);
  if ("error" in gate) return gate.error;
  if (!gate.mayEdit) return forbidden(NO_TASK_EDIT_RIGHT);

  try {
    const body = await readJsonBody(req);
    const tasks = sortTasks(gate.step.tasks);
    const order = (tasks[tasks.length - 1]?.order ?? 0) + 1;
    // Not more than allowed, also if two people add at the same moment.
    const roomFor = (count: number) => ({
      ...gate.filter,
      [`tasks.${TASK_LIMITS.tasks - count}`]: { $exists: false },
    });

    if ((body as { fromDescription?: unknown } | null)?.fromDescription) {
      const { titles, rest } = tasksFromDescription(gate.step.description);
      if (!titles.length) {
        return badRequest("In der Beschreibung steht keine einfache Liste.");
      }
      if (tasks.length + titles.length > TASK_LIMITS.tasks) {
        return badRequest(TOO_MANY);
      }
      // Only if the text is still the same: a second click finds no list.
      const { matchedCount } = await Step.updateOne(
        { ...roomFor(titles.length), description: gate.step.description },
        {
          $push: {
            tasks: {
              $each: newTasks(
                titles.map((title) => ({ title })),
                randomUUID,
                order
              ),
            },
          },
          ...(rest
            ? { $set: { description: rest } }
            : { $unset: { description: 1 } }),
        }
      );
      return matchedCount
        ? answerWithStep(gate, 201)
        : badRequest(
            "Der Schritt wurde gerade geändert. Bitte die Seite neu laden."
          );
    }

    const input = parseTaskInput(body);
    if ("error" in input) return badRequest(input.error);
    const { matchedCount } = await Step.updateOne(roomFor(1), {
      $push: { tasks: newTask(input, order, randomUUID()) },
    });
    return matchedCount ? answerWithStep(gate, 201) : badRequest(TOO_MANY);
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost);
