import { z } from "zod";
import { getSubmitUpdateRights } from "@com.synergy/frontend-backend-dashboard/access";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { ProposalLine } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { search } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/search";
import { dayLabel } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  parseTaskInput,
  TASK_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/orders/stepTasks";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { NO_TASK_EDIT_RIGHT, openStepTasks } from "../../_stepTasks";
import { GET as planRoute } from "../../submits/[id]/steps/[stepId]/plan/route";
import {
  allowed,
  projectOf,
  readRoute,
  submitOf,
  type ToolContext,
} from "../_context";
import { cardLines, projectLine } from "./_cards";
import { anfrage, day, id } from "./_inputs";
import { readSteps, stepOf, titleOf } from "./steps";

const schritt = id(
  "Kennung des Schritts aus schritte_lesen. Ohne Angabe: der aktuelle Schritt."
).optional();

/** The checked task, or what is wrong with it as a sentence. */
function taskOf(input: { title: string; needsPhoto: boolean }) {
  const task = parseTaskInput(input);
  if ("error" in task) throw new ToolError(task.error);
  return task;
}

/** The step a card is about, opened like in the routes for tasks. */
async function openStep(
  context: ToolContext,
  named: string | undefined,
  stepId: string | undefined,
  toEdit: boolean
) {
  const submitId = submitOf(context, named);
  await projectOf(context, submitId);
  const target = stepId ?? (await readSteps(context, submitId)).currentId;
  if (!target) {
    throw new ToolError(
      "Es gibt keinen aktuellen Schritt. Nenn einen Schritt."
    );
  }
  const { step } = await stepOf(context, submitId, target);
  const gate = await allowed(
    openStepTasks(context.req, { id: submitId, stepId: target })
  );
  if (toEdit && !gate.mayEdit) throw new ToolError(NO_TASK_EDIT_RIGHT);
  return {
    submitId,
    stepId: target,
    step,
    lines: cardLines(await projectLine(context, submitId), {
      label: say("Schritt"),
      value: titleOf(step),
    }),
  };
}

export const moveStep = proposeTool({
  name: "schritt_weiterschalten",
  description:
    "Karte: Der nächste Schritt einer Anfrage wird der aktuelle. Mit `schritt` ein bestimmter anderer, auch zurück. Nur für das Büro. Der Kunde bekommt dabei keine E-Mail; das geht nur auf der Seite Schritte.",
  input: z.object({
    anfrage,
    schritt: id("Kennung des Schritts, der aktuell werden soll").optional(),
  }),
  status: "Bereitet den nächsten Schritt vor …",
  async run({ anfrage: named, schritt: wanted }, context: ToolContext) {
    const gate = await projectOf(context, named);
    const { submitId } = gate;
    if (!getSubmitUpdateRights(gate.ctx, gate.submit, false).status) {
      throw new ToolError("Den aktuellen Schritt ändert nur das Büro.");
    }
    const { steps, currentId } = await readSteps(context, submitId);
    const at = steps.findIndex(({ _id }) => _id === currentId);
    const next = wanted
      ? steps.find(({ _id }) => _id === wanted)
      : steps[at + 1];
    if (!next) {
      throw new ToolError(
        wanted
          ? "Diesen Schritt gibt es hier nicht."
          : "Das ist schon der letzte Schritt."
      );
    }
    if (next._id === currentId) {
      throw new ToolError("Das ist schon der aktuelle Schritt.");
    }
    const current = steps[at];
    const open = current?.tasks?.filter((task) => !task.done) ?? [];
    return {
      title: say("Schritt weiterschalten"),
      lines: cardLines(
        await projectLine(context, submitId),
        current && { label: say("Jetzt"), value: titleOf(current) },
        { label: say("Dann"), value: titleOf(next) },
        !!open.length && {
          label: say("Noch nicht erledigt"),
          value: open.map(({ title }) => title).join("\n"),
        },
        { label: say("Kunde"), value: say("Bekommt keine E-Mail.") }
      ),
      action: proposalAction(
        "currentStep",
        { submitId },
        { currentStepId: next._id }
      ),
    };
  },
});

export const addTasks = proposeTool({
  name: "aufgaben_anlegen",
  description:
    "Karten: neue Aufgaben in einem Schritt, eine Karte je Aufgabe. Für Fälligkeit und zuständige Person ist schritt_planen da; sie gelten für den ganzen Schritt.",
  input: z.object({
    anfrage,
    schritt,
    aufgaben: z
      .array(
        z.object({
          titel: z.string().describe("Was zu tun ist, kurz"),
          foto_noetig: z.boolean().optional(),
        })
      )
      .min(1)
      .max(10),
  }),
  status: "Bereitet Aufgaben vor …",
  async run(input, context: ToolContext) {
    const { submitId, stepId, step, lines } = await openStep(
      context,
      input.anfrage,
      input.schritt,
      true
    );
    if ((step.tasks?.length ?? 0) + input.aufgaben.length > TASK_LIMITS.tasks) {
      throw new ToolError(
        `Höchstens ${TASK_LIMITS.tasks} Aufgaben je Schritt.`
      );
    }
    return input.aufgaben.map(({ titel, foto_noetig }) => {
      const task = taskOf({ title: titel, needsPhoto: !!foto_noetig });
      return {
        title: say("Aufgabe anlegen"),
        lines: cardLines(
          {
            label: say("Aufgabe"),
            value: task.title,
            edit: {
              field: "title",
              type: "text",
              maxLength: TASK_LIMITS.title,
            },
          },
          lines,
          task.needsPhoto && {
            label: say("Foto"),
            value: say("Wird verlangt."),
          }
        ),
        action: proposalAction("taskAdd", { submitId, stepId }, task),
      };
    });
  },
});

export const changeTask = proposeTool({
  name: "aufgabe_aendern",
  description:
    "Karte: eine Aufgabe abhaken, wieder öffnen oder umbenennen. Abhaken darf jeder, der die Aufgabe sieht.",
  input: z.object({
    anfrage,
    schritt,
    aufgabe: z.string().max(64).describe("Kennung aus schritte_lesen"),
    erledigt: z.boolean().optional().describe("true = abhaken"),
    titel: z.string().optional().describe("Nur zum Umbenennen"),
  }),
  status: "Bereitet die Aufgabe vor …",
  async run(input, context: ToolContext) {
    const isRenamed = input.erledigt === undefined;
    if (isRenamed && !input.titel) {
      throw new ToolError(
        "Sag, was sich ändern soll: `erledigt` oder `titel`."
      );
    }
    const { submitId, stepId, step, lines } = await openStep(
      context,
      input.anfrage,
      input.schritt,
      isRenamed
    );
    const task = step.tasks?.find((entry) => entry.id === input.aufgabe);
    if (!task) throw new ToolError("Diese Aufgabe gibt es hier nicht.");
    const ids = { submitId, stepId, taskId: task.id };
    if (isRenamed) {
      const next = taskOf({
        title: input.titel ?? "",
        needsPhoto: task.needsPhoto,
      });
      return {
        title: say("Aufgabe umbenennen"),
        lines: cardLines(
          { label: say("Bisher"), value: task.title },
          {
            label: say("Neu"),
            value: next.title,
            edit: {
              field: "title",
              type: "text",
              maxLength: TASK_LIMITS.title,
            },
          },
          lines
        ),
        action: proposalAction("taskChange", ids, next),
      };
    }
    if (!!task.done === input.erledigt) {
      throw new ToolError(
        task.done
          ? "Diese Aufgabe ist schon abgehakt."
          : "Diese Aufgabe ist noch offen."
      );
    }
    const isPhotoMissing =
      input.erledigt && task.needsPhoto && !task.photos?.length;
    return {
      title: say(input.erledigt ? "Aufgabe abhaken" : "Aufgabe wieder öffnen"),
      lines: cardLines(
        { label: say("Aufgabe"), value: task.title },
        lines,
        isPhotoMissing && {
          label: say("Foto"),
          value: say("Wird verlangt und fehlt noch."),
        }
      ),
      action: proposalAction("taskChange", ids, { done: input.erledigt }),
    };
  },
});

export const planStep = proposeTool({
  name: "schritt_planen",
  description:
    "Karte: Fälligkeit und zuständige Person eines Schritts setzen oder wegnehmen (null). Zuständig sein können das Büro und wer bei dem Schritt dabei ist; die Karte bietet diese Personen an.",
  input: z.object({
    anfrage,
    schritt,
    faellig: day("Fällig am").nullable().optional(),
    zustaendig: z
      .string()
      .max(100)
      .nullable()
      .optional()
      .describe("Name oder Kennung; „ich“ für die Person, die fragt"),
  }),
  status: "Bereitet den Schritt vor …",
  async run(input, context: ToolContext) {
    const { faellig, zustaendig } = input;
    if (faellig === undefined && zustaendig === undefined) {
      throw new ToolError(
        "Sag, was sich ändern soll: `faellig` oder `zustaendig`."
      );
    }
    const { submitId, stepId, step, lines } = await openStep(
      context,
      input.anfrage,
      input.schritt,
      true
    );
    let assignee: ProposalLine | null = null;
    if (zustaendig === null) {
      assignee = { label: say("Zuständig"), value: say("Niemand mehr") };
    } else if (zustaendig !== undefined) {
      const { people } = await readRoute<{
        people: { _id: string; name: string }[];
      }>(context, planRoute, {
        path: `submits/${submitId}/steps/${stepId}/plan`,
        params: { id: submitId, stepId },
      });
      assignee = {
        label: say("Zuständig"),
        value: personIn(people, zustaendig, context.ctx.dbUserId)._id,
        edit: {
          field: "assigneeId",
          type: "choice",
          options: people.map(({ _id, name }) => ({ value: _id, label: name })),
        },
      };
    }
    return {
      title: say("Schritt planen"),
      lines: cardLines(
        lines,
        faellig !== undefined && {
          label: say("Fällig"),
          value: say(faellig ? (dayLabel(faellig) ?? "") : "Kein Datum mehr"),
        },
        faellig !== undefined &&
          !!step.dueDate && {
            label: say("Bisher fällig"),
            value: say(dayLabel(step.dueDate) ?? ""),
          },
        assignee,
        zustaendig !== undefined &&
          !!step.assigneeName && {
            label: say("Bisher zuständig"),
            value: step.assigneeName,
          }
      ),
      action: proposalAction(
        "stepPlan",
        { submitId, stepId },
        {
          ...(faellig === undefined ? {} : { dueDate: faellig }),
          ...(assignee
            ? { assigneeId: assignee.edit ? assignee.value : null }
            : {}),
        }
      ),
    };
  },
});

/** The one person that is meant; several with the name are asked about. */
export function personIn<T extends { _id: string; name: string }>(
  people: readonly T[],
  wanted: string,
  ownId: string
): T {
  const own = /^(ich|mich|mir)$/i.test(wanted.trim());
  const byId = people.find(({ _id }) => _id === (own ? ownId : wanted));
  if (byId) return byId;
  const { found, isExact } = search(
    people.map((person) => ({ name: person.name, text: "", person })),
    wanted
  );
  if (isExact && found.length === 1) return found[0].person;
  throw new ToolError(
    isExact && found.length
      ? "Dieser Name passt zu mehreren Personen. Frag, wer gemeint ist."
      : own
        ? "Diese Person selbst kann hier nicht zuständig sein."
        : "Zuständig sein können das Büro und wer bei diesem Schritt dabei ist."
  );
}
