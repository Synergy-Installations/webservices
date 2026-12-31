import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  FORM_LIMITS,
  type QuestionnaireDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  type FormDetails,
  type FormsContext,
  formState,
  FORM_STATES,
  type FormView,
  parseFormName,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import {
  KIND_KEYS,
  QUESTION_KINDS,
} from "@com.synergy/frontend-backend-dashboard/forms/kinds";
import {
  type FormOutline,
  outlineOf,
  withOutline,
} from "@com.synergy/frontend-backend-dashboard/forms/outline";
import {
  mayPublish,
  publishProblems,
} from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import {
  STARTER_KEYS,
  STARTERS,
} from "@com.synergy/frontend-backend-dashboard/forms/starters";
import type { PvConfiguratorView } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import {
  parsePvOptions,
  type PvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as configuratorRoute } from "../../pv-configurators/[id]/route";
import { GET as configuratorsRoute } from "../../pv-configurators/route";
import { GET as numbersRoute } from "../../questionnaires/[id]/numbers/route";
import { GET as formRoute } from "../../questionnaires/[id]/route";
import { GET as questionsRoute } from "../../questionnaires/questions/route";
import { GET as formsRoute } from "../../questionnaires/route";
import { readRoute, type ToolContext } from "../_context";
import { cardLines } from "../_tools/_cards";
import { id } from "../_tools/_inputs";
import { kept, needed, plainWords, readingTool, valid, weighty } from "./_area";

const PV_PARTS = {
  countries: "Länder",
  regions: "Gebiet",
  modules: "Module",
  storage: "Speicher",
  extras: "Zusatzleistungen",
  prices: "Preisanzeige",
  assumptions: "Annahmen",
  texts: "Texte",
} as const satisfies Record<keyof PvOptions, string>;

const shownForm = (form: FormView) => ({
  id: form.id,
  name: form.name,
  stand: FORM_STATES[formState(form)],
  seite: `/dashboard/frageboegen/${form.id}`,
});

const FORM_ID = "Nenn die Kennung des Fragebogens.";
const PV_ID = "Nenn die Kennung des PV-Konfigurators.";

export const readForms = readingTool({
  name: "frageboegen_lesen",
  text: "Eigene Fragebögen und PV-Konfiguratoren der Firma.",
  status: "Liest die Fragebögen …",
  uses: ["kennung"],
  readings: {
    alle: {
      text: "alle Fragebögen mit Stand",
      route: formsRoute,
      at: () => ({ path: "questionnaires" }),
      pick: ({ forms }: { forms: FormView[] }) => forms.map(shownForm),
    },
    einer: {
      text: "ein Fragebogen mit Seiten, Fragen und dem, was vor dem Veröffentlichen fehlt",
      route: formRoute,
      at: ({ kennung }) => {
        const form = needed(kennung, FORM_ID);
        return { path: `questionnaires/${form}`, params: { id: form } };
      },
      pick: (opened: { form: FormDetails; context: FormsContext }) => ({
        ...shownForm(opened.form),
        entwurf: outlineOf(opened.form.draft),
        fehlt: publishProblems(opened.form.draft, opened.context).map(
          ({ text, isBlocking }) =>
            isBlocking ? text : `${text} (nur Hinweis)`
        ),
      }),
    },
    zahlen: {
      text: "wie viele einen Fragebogen in den letzten 30 Tagen geöffnet, begonnen und abgeschickt haben",
      route: numbersRoute,
      at: ({ kennung }) => {
        const form = needed(kennung, FORM_ID);
        return {
          path: `questionnaires/${form}/numbers`,
          params: { id: form },
          query: { days: "30" },
        };
      },
    },
    fragen: {
      text: "alle Fragen aller Fragebögen, etwa für Regeln",
      route: questionsRoute,
      at: () => ({ path: "questionnaires/questions" }),
      pick: (forms: any[]) =>
        forms.map(({ id: key, name, questions }) => ({
          id: key,
          name,
          fragen: questions.map((question: any) => ({
            kennung: question.key,
            art: question.kind,
            titel: question.title,
            antworten: question.options.map((option: any) => ({
              kennung: option.key,
              text: option.label,
            })),
          })),
        })),
    },
    pv_konfiguratoren: {
      text: "alle PV-Konfiguratoren und in welchen Fragebögen sie stehen",
      route: configuratorsRoute,
      at: () => ({ path: "pv-configurators" }),
      pick: (list: (PvConfiguratorView & { usedIn: string[] })[]) =>
        list.map(({ options: _, version: _version, ...rest }) => rest),
    },
    pv_konfigurator: {
      text: "einer davon mit allen Einstellungen",
      route: configuratorRoute,
      at: ({ kennung }) => {
        const key = needed(kennung, PV_ID);
        return { path: `pv-configurators/${key}`, params: { id: key } };
      },
      isRaw: true,
    },
  },
});

/* ------------------------------------------------------------------ */

const question = z.object({
  kennung: z
    .string()
    .max(40)
    .describe("Bei einer Frage, die es schon gibt")
    .optional(),
  art: z
    .enum(KIND_KEYS as [(typeof KIND_KEYS)[number]])
    .describe(
      KIND_KEYS.map((key) => `${key}: ${QUESTION_KINDS[key].label}`).join(", ")
    ),
  titel: z.string().max(FORM_LIMITS.title),
  hilfe: z.string().max(500).optional(),
  pflicht: z.boolean().optional(),
  antworten: z
    .array(z.string().max(FORM_LIMITS.title))
    .max(FORM_LIMITS.options)
    .describe("Bei choice, multiple und cards")
    .optional(),
  einheit: z.string().max(20).optional(),
  von: z.number().optional(),
  bis: z.number().optional(),
  nur_wenn: z
    .object({
      frage: z.string().describe("Titel einer früheren Frage, wörtlich"),
      antworten: z.array(z.string()).min(1).max(10).describe("Eine davon"),
    })
    .optional(),
});

/** The draft on a card: every page with its questions. */
const pagesOf = (draft: QuestionnaireDefinition) =>
  draft.pages.map((page, at) => ({
    label:
      `${say(`Seite ${at + 1}`)}${page.title ? `: ${page.title}` : ""}`.slice(
        0,
        80
      ),
    value:
      page.questions
        .map((asked) => {
          const answers = asked.options.map(({ label }) => label).join(", ");
          return [
            asked.title || say(QUESTION_KINDS[asked.kind].label),
            asked.required ? ` (${say("Pflicht")})` : "",
            asked.showIf ? ` (${say("nur manchmal")})` : "",
            answers && `: ${answers}`,
          ].join("");
        })
        .join("\n") || say("Noch keine Frage"),
  }));

const openForm = (context: ToolContext, form: string) =>
  readRoute<{ form: FormDetails; context: FormsContext }>(context, formRoute, {
    path: `questionnaires/${form}`,
    params: { id: form },
  });

export const draftForm = proposeTool({
  name: "fragebogen_entwerfen",
  description: `Karte: einen neuen Fragebogen als Entwurf anlegen oder den Entwurf eines bestehenden ändern. Niemand außerhalb sieht ihn, bis er veröffentlicht wird. Beim Ändern vorher mit frageboegen_lesen lesen und in \`seiten\` immer alle Seiten und Fragen schicken, bestehende mit \`kennung\`; was fehlt, ist danach weg. Wenige klare Fragen, eine Seite je Thema. Kontakt und Datenschutz kommen von selbst dazu, wenn sie fehlen. Fertige Vorlagen für \`vorlage\`: ${STARTER_KEYS.map(
    (key) => `${key} (${STARTERS[key].name})`
  ).join(", ")}.`,
  input: z.object({
    fragebogen: id("Kennung, um ihn zu ändern").optional(),
    name: z.string().max(80).describe("Nur für die Firma sichtbar").optional(),
    vorlage: z
      .enum(STARTER_KEYS as [(typeof STARTER_KEYS)[number]])
      .describe("Mit einer fertigen Vorlage beginnen, unverändert")
      .optional(),
    titel: z.string().max(FORM_LIMITS.title).optional(),
    einleitung: z.string().max(1000).optional(),
    seiten: z
      .array(
        z.object({
          kennung: z.string().max(40).optional(),
          titel: z.string().max(FORM_LIMITS.title),
          text: z.string().max(1000).optional(),
          fragen: z.array(question).max(40),
        })
      )
      .max(FORM_LIMITS.pages)
      .optional(),
  }),
  status: "Entwirft den Fragebogen …",
  async run({ fragebogen, name, vorlage, ...outline }, context: ToolContext) {
    const opened = fragebogen
      ? await openForm(context, fragebogen)
      : // Refuses whoever may not build questionnaires.
        (await readRoute(context, formsRoute, { path: "questionnaires" }),
        null);
    const wanted = name ?? opened?.form.name ?? outline.titel;
    const checkedName = valid(parseFormName(wanted));
    if (!opened && vorlage) {
      if (outline.seiten) {
        throw new ToolError(
          "Entweder eine fertige Vorlage oder eigene Seiten, nicht beides."
        );
      }
      return {
        title: say("Fragebogen anlegen"),
        lines: [
          {
            label: say("Name"),
            value: checkedName,
            edit: { field: "name", type: "text" as const, maxLength: 80 },
          },
          { label: say("Vorlage"), value: say(STARTERS[vorlage].name) },
        ],
        action: proposalAction(
          "formNew",
          {},
          { name: checkedName, starter: vorlage }
        ),
      };
    }
    const draft = valid(
      withOutline(
        kept(
          outline as FormOutline,
          opened?.form.draft,
          "/dashboard/frageboegen"
        ),
        opened?.form.draft ?? null
      )
    );
    const lines = cardLines(
      {
        label: say("Name"),
        value: checkedName,
        edit: { field: "name", type: "text", maxLength: 80 },
      },
      { label: say("Überschrift"), value: draft.title },
      ...(outline.seiten || !opened ? pagesOf(draft) : [])
    );
    return opened
      ? {
          title: say("Fragebogen ändern"),
          lines: [
            ...lines,
            {
              label: say("Sichtbar"),
              value: say("Erst, wenn Sie ihn veröffentlichen"),
            },
          ],
          action: proposalAction(
            "formChange",
            { formId: opened.form.id },
            {
              version: opened.form.draftVersion,
              name: checkedName,
              draft: draft as unknown as Record<string, unknown>,
            }
          ),
        }
      : {
          title: say("Fragebogen als Entwurf anlegen"),
          lines,
          action: proposalAction(
            "formNew",
            {},
            {
              name: checkedName,
              draft: draft as unknown as Record<string, unknown>,
            }
          ),
        };
  },
});

export const publishForm = proposeTool({
  name: "fragebogen_veroeffentlichen",
  description:
    "Karte: den Entwurf eines Fragebogens online stellen, ihn stilllegen oder einen stillgelegten wieder öffnen.",
  input: z.object({
    fragebogen: id("Kennung"),
    aktion: z.enum(["veroeffentlichen", "stilllegen", "wieder_oeffnen"]),
  }),
  status: "Prüft den Fragebogen …",
  async run({ fragebogen, aktion }, context: ToolContext) {
    const { form, context: around } = await openForm(context, fragebogen);
    const lines = [
      { label: say("Fragebogen"), value: form.name },
      { label: say("Jetzt"), value: say(FORM_STATES[formState(form)]) },
    ];
    if (aktion === "veroeffentlichen") {
      const problems = publishProblems(form.draft, around);
      if (!mayPublish(problems)) {
        throw new ToolError(
          `So kann er noch nicht online gehen: ${problems
            .filter(({ isBlocking }) => isBlocking)
            .map(({ text }) => text)
            .join(" ")}`
        );
      }
      return weighty({
        title: say("Fragebogen veröffentlichen"),
        verb: say("Veröffentlichen"),
        lines: [...lines, ...pagesOf(form.draft)],
        meaning: {
          what: say("Der Entwurf ist sofort online."),
          who: say(
            "Alle mit dem Link können ihn ausfüllen; daraus werden Anfragen."
          ),
          undo: say("Sie können ihn jederzeit stilllegen."),
        },
        action: proposalAction(
          "formPublish",
          { formId: form.id },
          { version: form.draftVersion }
        ),
      });
    }
    const isRetired = aktion === "stilllegen";
    return weighty({
      title: say(
        isRetired ? "Fragebogen stilllegen" : "Fragebogen wieder öffnen"
      ),
      verb: say(isRetired ? "Stilllegen" : "Öffnen"),
      lines,
      meaning: {
        what: say(
          isRetired
            ? "Der Link zeigt danach nur noch, dass der Fragebogen geschlossen ist."
            : "Der Link geht wieder, mit der letzten Fassung."
        ),
        who: say("Betroffen sind alle, die den Link haben."),
        undo: say("Das können Sie jederzeit wieder ändern."),
      },
      action: proposalAction("formRetire", { formId: form.id }, { isRetired }),
    });
  },
});

export const changeConfigurator = proposeTool({
  name: "pv_konfigurator_aendern",
  description: `Karte: einen PV-Konfigurator anlegen, kopieren, umbenennen oder einen Teil seiner Einstellungen ändern. Vorher mit frageboegen_lesen (pv_konfigurator) lesen; \`wert\` ist der ganze Teil in derselben Form wie dort. Teile: ${Object.entries(
    PV_PARTS
  )
    .map(([key, name]) => `${key} (${name})`)
    .join(
      ", "
    )}. Die Preisliste lädt die Person selbst hoch: /dashboard/frageboegen/pv-konfiguratoren.`,
  input: z.object({
    konfigurator: id("Kennung; ohne Angabe entsteht ein neuer").optional(),
    kopie_von: id("Kennung, wenn der neue eine Kopie sein soll").optional(),
    name: z.string().max(80).optional(),
    teil: z.enum(Object.keys(PV_PARTS) as [keyof typeof PV_PARTS]).optional(),
    wert: z.unknown().optional().describe("Der neue Inhalt des Teils"),
  }),
  status: "Bereitet den PV-Konfigurator vor …",
  async run(
    { konfigurator, kopie_von, name, teil, wert },
    context: ToolContext
  ) {
    if (!konfigurator) {
      const list = await readRoute<PvConfiguratorView[]>(
        context,
        configuratorsRoute,
        { path: "pv-configurators" }
      );
      const original = kopie_von
        ? needed(
            list.find((entry) => entry.id === kopie_von),
            "Diesen PV-Konfigurator gibt es nicht."
          )
        : null;
      return {
        title: say("PV-Konfigurator anlegen"),
        lines: cardLines(
          {
            label: say("Name"),
            value: needed(name, "Nenn einen Namen."),
            edit: { field: "name", type: "text", maxLength: 80 },
          },
          !!original && {
            label: say("Kopie von"),
            value: say(`${original.name}, mit Preisliste`),
          }
        ),
        action: proposalAction(
          "pvNew",
          {},
          { name, ...(original ? { copyOf: original.id } : {}) }
        ),
      };
    }
    const stored = await readRoute<PvConfiguratorView & { usedIn: string[] }>(
      context,
      configuratorRoute,
      { path: `pv-configurators/${konfigurator}`, params: { id: konfigurator } }
    );
    const options = valid(
      parsePvOptions(
        teil
          ? {
              ...stored.options,
              [teil]: kept(
                wert,
                stored.options,
                "/dashboard/frageboegen/pv-konfiguratoren"
              ),
            }
          : stored.options
      )
    );
    return weighty({
      title: say("PV-Konfigurator ändern"),
      verb: say("Ändern"),
      lines: cardLines(
        { label: say("PV-Konfigurator"), value: stored.name },
        !!name &&
          name !== stored.name && { label: say("Neuer Name"), value: name },
        !!teil && {
          label: say(`${PV_PARTS[teil]}, bisher`),
          value: plainWords(stored.options[teil]),
        },
        !!teil && {
          label: say(`${PV_PARTS[teil]}, neu`),
          value: plainWords(options[teil]),
        },
        {
          label: say("Steht in"),
          value: stored.usedIn.join(", ") || say("Keinem Fragebogen"),
        }
      ),
      meaning: {
        what: say("Es gilt sofort, überall wo dieser PV-Konfigurator steht."),
        who: say("Betroffen sind alle, die ihn ab jetzt ausfüllen."),
        undo: say(
          "Sie können es wieder zurückstellen; im Protokoll steht der alte Stand."
        ),
      },
      action: proposalAction(
        "pvChange",
        { configuratorId: stored.id },
        {
          version: stored.version,
          name: name ?? stored.name,
          options: options as unknown as Record<string, unknown>,
        }
      ),
    });
  },
});
