import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { dayLabel } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  type CustomField,
  FIELD_TYPES,
  parseValues,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  EMPTY_TASK,
  FREE_TASK_LIMITS,
  parseTask,
  TASK_REPEATS,
  TASK_STATES,
  type TaskRow,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as contactRoute } from "../../contacts/[contactId]/route";
import { GET as noticesRoute } from "../../notices/route";
import { GET as fieldsRoute } from "../../submits/[id]/custom-fields/route";
import { GET as peopleRoute } from "../../tasks/people/route";
import { GET as tasksRoute } from "../../tasks/route";
import { GET as quietRoute } from "../../today/quiet/route";
import { GET as todayRoute } from "../../today/route";
import { projectOf, readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, day, id } from "../_tools/_inputs";
import { needed, readingTool, valid } from "./_area";

export const readDaily = readingTool({
  name: "alltag_lesen",
  text: "Heute, freie Aufgaben, Mitteilungen und die eigenen Felder der Firma.",
  status: "Sieht nach, was ansteht …",
  uses: ["anfrage"],
  readings: {
    heute: {
      text: "was auf diese Person wartet: Freigaben, Antworten, Termine, Zahlungen",
      route: todayRoute,
      at: () => ({ path: "today" }),
    },
    ruhige_projekte: {
      text: "Projekte, in denen lange nichts geschehen ist (nur Büro)",
      route: quietRoute,
      at: () => ({ path: "today/quiet" }),
    },
    alle_aufgaben: {
      text: "offene Aufgaben aller Personen, mit `anfrage` nur die einer Anfrage",
      route: tasksRoute,
      at: ({ anfrage: submitId }) => ({
        path: "tasks",
        query: { who: "all", submitId },
      }),
    },
    erledigte_aufgaben: {
      text: "erledigte Aufgaben aller Personen",
      route: tasksRoute,
      at: ({ anfrage: submitId }) => ({
        path: "tasks",
        query: { who: "all", done: "1", submitId },
      }),
    },
    zustaendige: {
      text: "Personen mit Kennung, denen eine Aufgabe gegeben werden kann, mit `anfrage` für eine Aufgabe darin",
      route: peopleRoute,
      at: ({ anfrage: submitId }) => ({
        path: "tasks/people",
        query: { submitId },
      }),
    },
    mitteilungen: {
      text: "die Mitteilungen dieser Person, die neuen zuerst",
      route: noticesRoute,
      at: () => ({ path: "notices" }),
    },
    eigene_felder: {
      text: "eigene Felder der Firma bei einer Anfrage mit ihren Werten",
      route: fieldsRoute,
      at: (input, context) => {
        const submitId = submitOf(context, input.anfrage);
        return {
          path: `submits/${submitId}/custom-fields`,
          params: { id: submitId },
          query: { of: "project" },
        };
      },
      pick: ({ fields, values }) =>
        fields.map((field: CustomField) => ({
          feld: field.id,
          name: field.label,
          art: FIELD_TYPES[field.type],
          auswahl: field.options.map(({ label }) => label),
          wert: valueText(
            field,
            Object.values<any>(values)[0]?.[field.id] ?? null
          ),
        })),
    },
  },
});

const words = {
  titel: z.string().max(FREE_TASK_LIMITS.title).optional(),
  notiz: z.string().max(FREE_TASK_LIMITS.note).optional(),
  zustaendig: id("Kennung der Person aus alltag_lesen (zustaendige)")
    .nullable()
    .optional(),
  faellig: day("Fällig am").nullable().optional(),
  wiederholung: z
    .enum(Object.keys(TASK_REPEATS) as [keyof typeof TASK_REPEATS])
    .nullable()
    .describe("Braucht einen Tag bei `faellig`")
    .optional(),
};

/** The names a card shows for the ids Claude has chosen. */
async function nameOf(
  context: ToolContext,
  assigneeId: string | null,
  submitId: string | null
): Promise<string> {
  if (!assigneeId) return say("Niemand");
  const { people } = await readRoute<{
    people: { _id?: string; id?: string; name: string }[];
  }>(context, peopleRoute, {
    path: "tasks/people",
    query: { submitId: submitId ?? undefined },
  });
  return needed(
    people.find((person) => (person._id ?? person.id) === assigneeId),
    "Diese Person kann hier nicht zuständig sein."
  ).name;
}

export const writeTask = proposeTool({
  name: "freie_aufgabe",
  description:
    "Karte: eine freie Aufgabe anlegen, ändern oder abhaken. Sie braucht keine Anfrage und keinen Schritt; Aufgaben in einem Schritt legt aufgaben_anlegen an. Zum Ändern `aufgabe` und nur, was anders wird.",
  input: z.object({
    aufgabe: id("Kennung der Aufgabe, um sie zu ändern").optional(),
    stand: z
      .enum(Object.keys(TASK_STATES) as [keyof typeof TASK_STATES])
      .describe("Nur beim Ändern: offen, in Arbeit oder erledigt")
      .optional(),
    ...words,
    zu_anfrage: id("Kennung der Anfrage, zu der sie gehört")
      .nullable()
      .optional(),
  }),
  status: "Bereitet die Aufgabe vor …",
  async run(input, context: ToolContext) {
    const { aufgabe, stand } = input;
    let stored: TaskRow | null = null;
    if (aufgabe) {
      for (const done of [undefined, "1"]) {
        const { rows } = await readRoute<{ rows: TaskRow[] }>(
          context,
          tasksRoute,
          { path: "tasks", query: { who: "all", done } }
        );
        stored ??=
          rows.find(
            ({ kind, id: key }) => kind === "task" && key === aufgabe
          ) ?? null;
      }
      needed(stored, "Diese Aufgabe gibt es nicht.");
    }
    if (stored && stand) {
      if (!stored.mayTick) {
        throw new ToolError("Den Stand ändert nur, wer zuständig ist.");
      }
      return {
        title: say(stand === "done" ? "Aufgabe abhaken" : "Stand der Aufgabe"),
        lines: [
          { label: say("Aufgabe"), value: stored.title },
          { label: say("Jetzt"), value: say(TASK_STATES[stored.state]) },
          { label: say("Dann"), value: say(TASK_STATES[stand]) },
        ],
        action: proposalAction(
          "freeTaskChange",
          { taskId: stored.id },
          { state: stand }
        ),
      };
    }
    if (stored && !stored.mayEdit) {
      throw new ToolError("Diese Aufgabe darf diese Person nicht ändern.");
    }
    const kept = <T>(next: T | undefined, before: T): T =>
      next === undefined ? before : next;
    const before = stored ?? EMPTY_TASK;
    const task = valid(
      parseTask({
        title: kept(input.titel, before.title),
        note: kept(input.notiz, before.note),
        submitId: kept(input.zu_anfrage, before.submitId),
        assigneeId: kept(input.zustaendig, before.assigneeId),
        dueDate: kept(input.faellig, before.dueDate),
        repeat: kept(input.wiederholung, before.repeat),
      })
    );
    if (task.submitId) await projectOf(context, task.submitId);
    const text = (field: "title" | "note") => ({
      field,
      type: field === "note" ? ("longText" as const) : ("text" as const),
      maxLength: FREE_TASK_LIMITS[field],
    });
    return {
      title: say(stored ? "Aufgabe ändern" : "Aufgabe anlegen"),
      lines: cardLines(
        { label: say("Aufgabe"), value: task.title, edit: text("title") },
        !!task.note && {
          label: say("Notiz"),
          value: task.note,
          edit: text("note"),
        },
        task.submitId
          ? await projectLine({ submitId: null }, task.submitId)
          : null,
        {
          label: say("Zuständig"),
          value: await nameOf(context, task.assigneeId, task.submitId),
        },
        {
          label: say("Fällig"),
          value: say(dayLabel(task.dueDate) ?? "Kein Tag"),
        },
        !!task.repeat && {
          label: say("Wiederholung"),
          value: say(TASK_REPEATS[task.repeat]),
        }
      ),
      action: stored
        ? proposalAction(
            "freeTaskChange",
            { taskId: stored.id },
            { ...task, revision: stored.revision }
          )
        : proposalAction("freeTask", {}, { ...task }),
    };
  },
});

export const changeNotices = proposeTool({
  name: "mitteilungen_aendern",
  description:
    "Karte: alle Mitteilungen dieser Person als gelesen vermerken, oder eine Anfrage für sie stumm oder wieder laut schalten. Was sie worüber bekommt, stellt sie auf der Seite /dashboard/ich/mitteilungen ein.",
  input: z.object({
    aktion: z.enum(["alle_gelesen", "stumm", "laut"]),
    anfrage,
  }),
  status: "Bereitet die Mitteilungen vor …",
  async run({ aktion, anfrage: named }, context: ToolContext) {
    if (aktion === "alle_gelesen") {
      const { unread } = await readRoute<{ unread: number }>(
        context,
        noticesRoute,
        { path: "notices" }
      );
      if (!unread) throw new ToolError("Es ist schon alles gelesen.");
      return {
        title: say("Alle Mitteilungen gelesen"),
        lines: [{ label: say("Neu sind gerade"), value: String(unread) }],
        action: proposalAction("noticesRead", {}, { all: true }),
      };
    }
    const { submitId } = await projectOf(context, named);
    return {
      title: say(
        aktion === "stumm" ? "Anfrage stumm schalten" : "Wieder benachrichtigen"
      ),
      lines: cardLines(await projectLine({ submitId: null }, submitId), {
        label: say("Gilt"),
        value: say("Nur für Sie. Andere merken davon nichts."),
      }),
      action: proposalAction(
        "projectMuted",
        {},
        { submitId, muted: aktion === "stumm" }
      ),
    };
  },
});

type Fields = (CustomField & { mayChange: boolean })[];

export const fillFields = proposeTool({
  name: "felder_ausfuellen",
  description:
    "Karte: Werte in eigenen Feldern der Firma bei einer Anfrage oder bei einem Kontakt. Die Kennungen der Felder nennen alltag_lesen (eigene_felder) und kontakte_lesen.",
  input: z.object({
    anfrage,
    kontakt: id("Kennung des Kontakts, statt einer Anfrage").optional(),
    werte: z
      .array(
        z.object({
          feld: z.string().max(60),
          wert: z
            .string()
            .max(2000)
            .describe(
              "Text, Zahl, JJJJ-MM-TT, ja/nein oder die Auswahl beim Namen; mehrere mit Komma; leer zum Löschen"
            ),
        })
      )
      .min(1)
      .max(20),
  }),
  status: "Bereitet die Felder vor …",
  async run({ anfrage: named, kontakt, werte }, context: ToolContext) {
    const submitId = kontakt ? null : submitOf(context, named);
    const { fields } = kontakt
      ? (
          await readRoute<{ own: { fields: Fields } }>(context, contactRoute, {
            path: `contacts/${kontakt}`,
            params: { contactId: kontakt },
          })
        ).own
      : await readRoute<{ fields: Fields }>(context, fieldsRoute, {
          path: `submits/${submitId}/custom-fields`,
          params: { id: submitId as string },
          query: { of: "project" },
        });
    const values = Object.fromEntries(
      werte.map(({ feld, wert }) => {
        const field = needed(
          fields.find((entry) => entry.id === feld && entry.mayChange),
          `Das Feld „${feld}“ gibt es nicht, oder diese Person darf es nicht ändern.`
        );
        return [feld, typed(field, wert.trim())];
      })
    );
    // Who may change what, `mayChange` said already; here only the values.
    const parsed = parseValues(fields, "admin", values);
    if ("errors" in parsed) return valid<never>(parsed);
    const lines = fields
      .filter((field) => field.id in values)
      .map((field) => ({
        label: field.label,
        value: valueText(field, parsed.values[field.id]) || say("Leer"),
      }));
    return {
      title: say("Eigene Felder ausfüllen"),
      lines: cardLines(
        submitId ? await projectLine(context, submitId) : null,
        lines
      ),
      action: submitId
        ? proposalAction(
            "projectFields",
            { submitId },
            { of: "project", values }
          )
        : proposalAction(
            "contactFields",
            { contactId: kontakt as string },
            { values }
          ),
    };
  },
});

/** What Claude writes for a field, as the form would send it. */
function typed(field: CustomField, text: string): unknown {
  if (!text) return null;
  const optionId = (name: string) =>
    needed(
      field.options.find(
        ({ label }) => label.toLowerCase() === name.trim().toLowerCase()
      ),
      `Bei „${field.label}“ gibt es „${name}“ nicht. Zur Wahl stehen: ${field.options.map(({ label }) => label).join(", ")}.`
    ).id;
  if (field.type === "choice") return optionId(text);
  if (field.type === "choices") return text.split(",").map(optionId);
  if (field.type === "yesNo") return /^(ja|yes|true|1)$/i.test(text);
  return text;
}
