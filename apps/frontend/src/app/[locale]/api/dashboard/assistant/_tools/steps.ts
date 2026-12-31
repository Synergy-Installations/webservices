import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { z } from "zod";
import {
  doneStepIds,
  dueLabel,
} from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import {
  countTasks,
  type StepTask,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { fileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import {
  compact,
  descriptionText,
  linkTo,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { TaskRow } from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { GET as mineRoute } from "../../steps/mine/route";
import { GET as submitRoute } from "../../submits/[id]/route";
import { GET as stepsRoute } from "../../submits/[id]/steps/route";
import { GET as tasksRoute } from "../../tasks/route";
import { ifAllowed, readRoute, submitOf, type ToolContext } from "../_context";
import { withoutSilentCompanies } from "../_elsewhere";
import { anfrage, id } from "./_inputs";

/** A step as the route sends it: only what this person may see. */
export interface SeenStep {
  _id: string;
  submitId: string;
  order?: number;
  title?: string;
  description?: unknown;
  assets?: { name?: string; filePath?: string }[];
  /** Missing for whoever may not see tasks. */
  tasks?: (StepTask & { doneByName?: string | null })[];
  dueDate?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
}

export async function readSteps(
  context: ToolContext,
  submitId: string
): Promise<{ steps: SeenStep[]; currentId: string | null }> {
  const params = { id: submitId };
  const [{ steps }, submit] = await Promise.all([
    readRoute<{ steps: SeenStep[] }>(context, stepsRoute, {
      path: `submits/${submitId}/steps`,
      params,
    }),
    readRoute<any>(context, submitRoute, {
      path: `submits/${submitId}`,
      params,
    }),
  ]);
  return { steps, currentId: submit.currentStep?._id ?? null };
}

/** One of the steps this person sees; Claude may only know those. */
export async function stepOf(
  context: ToolContext,
  submitId: string,
  stepId: string
): Promise<{ step: SeenStep; steps: SeenStep[]; currentId: string | null }> {
  const { steps, currentId } = await readSteps(context, submitId);
  const step = steps.find(({ _id }) => _id === stepId);
  if (!step) throw new ToolError("Diesen Schritt gibt es hier nicht.");
  return { step, steps, currentId };
}

export const titleOf = ({ title }: Pick<SeenStep, "title">): string =>
  title?.trim() || say("Schritt ohne Titel");

const taskView = ({
  id: taskId,
  title,
  done,
  doneByName,
  needsPhoto,
  photos,
}: NonNullable<SeenStep["tasks"]>[number]) => ({
  aufgabe: taskId,
  titel: title,
  erledigt: done,
  von: done ? doneByName : null,
  foto: photos?.length
    ? `${photos.length} vorhanden`
    : needsPhoto
      ? "fehlt noch"
      : null,
});

/** The steps of an Anfrage, with the open tasks of each. */
export async function stepsOf(context: ToolContext, submitId: string) {
  const { steps, currentId } = await readSteps(context, submitId);
  const done = doneStepIds(steps, new Map([[submitId, currentId]]));
  const today = todayInVienna();
  return steps.map((step) => {
    const { _id, tasks, dueDate, assigneeName } = step;
    return {
      schritt: _id,
      titel: titleOf(step),
      stand:
        _id === currentId ? "aktuell" : done.has(_id) ? "erledigt" : "offen",
      faellig: dueLabel(dueDate, today),
      zustaendig: assigneeName,
      aufgabenErledigt: tasks?.length
        ? `${countTasks(tasks).done} von ${tasks.length}`
        : null,
      offeneAufgaben: tasks?.filter((task) => !task.done).map(taskView),
      link: linkTo.step(submitId, _id),
    };
  });
}

export const listSteps = readTool({
  name: "schritte_lesen",
  description:
    "Die Schritte einer Anfrage der Reihe nach: Stand (erledigt, aktuell, offen), Fälligkeit, wer zuständig ist, Aufgaben. Mit `schritt` zusätzlich Beschreibung, alle Aufgaben und Dateien dieses Schritts. Liefert die Kennungen, die schritt_…- und aufgabe_…-Werkzeuge brauchen.",
  input: z.object({
    anfrage,
    schritt: id("Kennung eines Schritts, für alle Einzelheiten").optional(),
  }),
  status: "Liest die Schritte …",
  async run({ anfrage: named, schritt }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const steps = await stepsOf(context, submitId);
    if (!schritt)
      return { data: compact({ anfrage: submitId, schritte: steps }) };
    const { step } = await stepOf(context, submitId, schritt);
    return {
      data: compact({
        anfrage: submitId,
        ...steps.find((entry) => entry.schritt === schritt),
        offeneAufgaben: null,
        aufgaben: step.tasks?.map(taskView),
        beschreibung: shorten(descriptionText(step.description), 6_000),
        dateien: step.assets?.map(({ name, filePath }) => ({
          datei:
            filePath &&
            fileKey({ submitId, kind: "step", itemId: schritt }, filePath),
          name,
        })),
        nachrichten: linkTo.stepChat(submitId, schritt),
      }),
    };
  },
});

export const listOwnSteps = readTool({
  name: "meine_aufgaben",
  description:
    "Was diese Person offen hat, das Dringendste zuerst: Schritte in allen Anfragen und freie Aufgaben.",
  input: z.object({}),
  status: "Liest Ihre Aufgaben …",
  async run(_input, context: ToolContext) {
    const reading = readRoute<{
      steps: {
        _id: string;
        submitId: string;
        projectName: string;
        title: string;
        dueDate: string | null;
        tasks: { done: number; total: number };
        company?: { id: string; name: string };
      }[];
    }>(context, mineRoute, { path: "steps/mine" });
    const [own, free] = await Promise.all([
      reading,
      ifAllowed(
        readRoute<{ rows: TaskRow[] }>(context, tasksRoute, {
          path: "tasks",
          query: { who: "me" },
        })
      ),
    ]);
    const steps = await withoutSilentCompanies(own.steps);
    const today = todayInVienna();
    return {
      data: compact({
        anzahl: steps.length,
        freieAufgaben: free?.rows
          .filter(({ kind }) => kind === "task")
          .slice(0, 40)
          .map((task) => ({
            aufgabe: task.id,
            titel: task.title,
            notiz: task.note,
            projekt: task.projectName,
            faellig: dueLabel(task.dueDate, today),
          })),
        schritte: steps.slice(0, 40).map((step) => ({
          anfrage: step.submitId,
          projekt: step.projectName,
          firma: step.company?.name,
          schritt: step._id,
          titel: step.title,
          faellig: dueLabel(step.dueDate, today),
          aufgabenErledigt: step.tasks.total
            ? `${step.tasks.done} von ${step.tasks.total}`
            : null,
          link: linkTo.step(step.submitId, step._id),
        })),
      }),
    };
  },
});
