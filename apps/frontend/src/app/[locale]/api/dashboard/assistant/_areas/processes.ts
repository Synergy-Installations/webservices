import { z } from "zod";
import type { ProjectProcesses } from "@com.synergy/frontend-backend-dashboard/api/processes";
import { dayLabel } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { differing } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  CONDITION_KINDS,
  RULE_EVENTS,
  RULE_PLACEHOLDERS,
  RULE_REQUEST_KINDS,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import {
  SETUP_PARTS,
  type StoredSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/setupParts";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  BLOCK_KINDS,
  EXTRA_CONDITION_KINDS,
  PROCESS_ACTION_KINDS,
  PROCESS_LIMITS,
  WEBHOOK_FIELDS,
} from "@com.synergy/frontend-backend-dashboard/processes/blocks";
import { diagramOf } from "@com.synergy/frontend-backend-dashboard/processes/diagram";
import {
  confirmedByCard,
  forAssistant,
  processFromAssistant,
} from "@com.synergy/frontend-backend-dashboard/processes/fromAssistant";
import {
  blockNeeds,
  switchedOff,
  triggerNeeds,
} from "@com.synergy/frontend-backend-dashboard/processes/needs";
import {
  type Process,
  processErrors,
  processReachesCustomers,
  type ProcessSetup,
  startWords,
} from "@com.synergy/frontend-backend-dashboard/processes/process";
import { PROCESS_RIGHTS } from "@com.synergy/frontend-backend-dashboard/processes/rights";
import {
  CARD_STATES,
  RUN_STATES,
} from "@com.synergy/frontend-backend-dashboard/processes/run";
import type {
  ProcessRunView,
  RunButton,
} from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { namesFor } from "@com.synergy/frontend-backend-dashboard/processes/serverNames";
import {
  processForService,
  SMALL_PROCESSES,
} from "@com.synergy/frontend-backend-dashboard/processes/shipped";
import { allBlocks } from "@com.synergy/frontend-backend-dashboard/processes/tree";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import { GET as runsRoute } from "../../settings/processes/runs/route";
import { GET as setupRoute } from "../../settings/setup/[part]/route";
import { GET as projectRoute } from "../../submits/[id]/processes/route";
import { readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, id } from "../_tools/_inputs";
import {
  changeLines,
  kept,
  needed,
  readingTool,
  valid,
  weighty,
} from "./_area";

const PAGE = "/dashboard/einstellungen/ablaeufe";
const SETUP = {
  path: "settings/setup/processes",
  params: { part: "processes" },
};

const keysOf = (labels: Record<string, string>): string =>
  Object.entries(labels)
    .map(([key, label]) => `${key} (${label})`)
    .join(", ");

/** How one looks, told only when one is read. For Claude. */
const SHAPE = [
  `inhalt: { name, note (wofür er gut ist, ein Satz), trigger, conditions, inputs, blocks }. Immer alle blocks schicken, von oben nach unten.`,
  `trigger: { kind: "event", event } | { kind: "manual" } | { kind: "schedule", every: "day"|"week", weekday: 1 bis 7, each: "project"|"company" } | { kind: "webhook", each: "project"|"company" }. Ereignisse: ${RULE_EVENTS.join(", ")}.`,
  `conditions (am Anfang, alle müssen stimmen), kind: ${keysOf(CONDITION_KINDS)}: { kind: "source", sources }, { kind: "step", is, title }, { kind: "power", op: "min"|"max", value }, { kind: "service", is, service: key der Leistung }, { kind: "amount", op, cents }, { kind: "offerAnswered", is }, { kind: "person", is, personId }, { kind: "field", fieldId, op, value }.`,
  `blocks, kind: ${keysOf(BLOCK_KINDS)}. Jeder Baustein kann eine id haben (Kleinbuchstaben, Ziffern, Bindestrich); bestehende ids behalten.`,
  `{ kind: "action", action } mit action.kind: ${keysOf(PROCESS_ACTION_KINDS)}: { kind: "mail", to: "customer"|"office"|"person", personId, subject, body }, { kind: "notify", to: "office"|"person", personId, text }, { kind: "task", title, needsPhoto }, { kind: "addPerson", personId }, { kind: "nextStep" }, { kind: "setField", fieldId, value }, { kind: "template", templateKey }, { kind: "request", what: ${RULE_REQUEST_KINDS.map((kind) => `"${kind}"`).join("|")}, title, hint, to: "customer"|"crew", days, isRequired }, { kind: "requestMissing", to, days }, { kind: "askDay", title, hint, count, from, days, reserves }, { kind: "offerDraft" }, { kind: "taskFor", title, note, personId, days }, { kind: "setStep", title }, { kind: "startProcess", processId }, { kind: "webhook", url, fields: [${Object.keys(WEBHOOK_FIELDS).join(", ")}] }. days: Frist in Tagen, 0 = keine.`,
  `{ kind: "wait", until, late: { days, blocks } }: until { kind: "event", events } | { kind: "requests" } (bis alles Angeforderte da ist) | { kind: "duration", amount, unit: "days"|"hours" } | { kind: "date", of: "booking"|"field"|"day", fieldId, day, offset }. late: was geschieht, wenn es nach so vielen Tagen nicht da ist, zum Beispiel erinnern; danach geht es weiter. Bei duration und einem festen Tag ohne late.`,
  `{ kind: "branch", paths: [{ conditions, blocks }], otherwise: blocks }: der erste Weg, bei dem alles stimmt. conditions wie oben und dazu ${keysOf(EXTRA_CONDITION_KINDS)}: { kind: "missing", is }, { kind: "happened", is, event }, { kind: "result", is, blockId, option }, { kind: "input", is, key, text }.`,
  `{ kind: "approval", text (die Frage), to: "office"|"person", personId, days, no: blocks }: bei Nein oder ohne Antwort geschieht nur no, dann ist Ende.`,
  `{ kind: "assistant", instruction, allowed: [${keysOf(PROCESS_RIGHTS)}], messages: [{ to, subject, body }], result: "text"|"choice", options, days }. allowed nur, was die Person ausdrücklich will; sonst leer, dann fragt er das Büro.`,
  `{ kind: "end", note }.`,
  `Platzhalter in Texten: ${Object.keys(RULE_PLACEHOLDERS)
    .map((key) => `{{${key}}}`)
    .join(
      ", "
    )}; in Texten an das Büro auch {{ergebnis}} (des letzten Assistenten) und {{angabe.key}}. personId ohne Angabe: "".`,
  `Höchstens ${PROCESS_LIMITS.blocks} Bausteine, ${PROCESS_LIMITS.depth} Ebenen. Nachrichten an Kunden schreibst du fertig aus, in Sie-Form.`,
];

/** The shipped ones, by the name they have for Claude. */
const templatesFor = async (): Promise<Process[]> => [
  ...(await loadSetup("services")).services
    .filter(({ isOn }) => isOn)
    .map(({ key, name }) => processForService({ key, name })),
  ...SMALL_PROCESSES,
];
const PREFIX = "vorlage:";

const runShape = (run: ProcessRunView) => ({
  lauf: run._id,
  ablauf: run.name,
  projekt: run.project,
  anfrage: run.submitId,
  stand: RUN_STATES[run.state],
  hinweis: run.note,
  gerade: run.current?.words,
  frage: run.current?.question,
  seit:
    run.current?.since && dayLabel(todayInVienna(new Date(run.current.since))),
  begonnen: dayLabel(todayInVienna(new Date(run.startedAt))),
  beendet: run.endedAt && dayLabel(todayInVienna(new Date(run.endedAt))),
  bisher: run.steps.map(({ blockId, words, text, deeds }) => ({
    baustein: blockId,
    was: words,
    ergebnis: text,
    getan: deeds.map(({ key, text: done, mayUndo }) => ({
      schluessel: key,
      was: done,
      zuruecknehmbar: mayUndo || null,
    })),
  })),
  vorschlaege: run.cards.map(({ id: card, words, why, state, lines }) => ({
    vorschlag: card,
    was: words,
    warum: why,
    stand: CARD_STATES[state],
    inhalt: lines.map(({ label, value }) => `${label}: ${value}`),
  })),
});

export const readProcesses = readingTool({
  name: "ablaeufe_lesen",
  text: "Abläufe: was von selbst Schritt für Schritt geschieht. Vor jeder Änderung lesen.",
  status: "Sieht bei den Abläufen nach …",
  uses: ["anfrage", "suche"],
  readings: {
    im_projekt: {
      text: "was in einem Projekt läuft, worauf es wartet, was zu entscheiden ist und was man dort starten kann",
      route: projectRoute,
      at: ({ anfrage: named }, context) => {
        const submitId = submitOf(context, named);
        return {
          path: `submits/${submitId}/processes`,
          params: { id: submitId },
        };
      },
      pick: ({ isPaused, runs, startable }: ProjectProcesses) => ({
        alle_angehalten: isPaused || null,
        laeufe: runs.map(runShape),
        starten: startable.map(({ id: key, name, note }) => ({
          ablauf: key,
          name,
          wofuer: note,
        })),
      }),
    },
    liste: {
      text: "alle Abläufe der Firma und die Vorlagen; und wie ein Ablauf geschrieben wird",
      route: setupRoute,
      at: () => SETUP,
      pick: async ({ value }: StoredSetup<"processes">) => ({
        so_sieht_ein_ablauf_aus: SHAPE,
        alle_angehalten: value.isPaused,
        ablaeufe: value.processes.map((process) => ({
          ablauf: process.id,
          name: process.name,
          wofuer: process.note,
          beginnt: startWords(process),
          an: process.isOn,
          entwurf: process.isDraft,
        })),
        vorlagen: (await templatesFor()).map(({ origin, name, note }) => ({
          ablauf: PREFIX + origin,
          name,
          wofuer: note,
        })),
      }),
      isRaw: true,
    },
    einer: {
      text: "ein Ablauf oder eine Vorlage mit allem, `suche` ist die Kennung aus liste",
      route: setupRoute,
      at: () => SETUP,
      pick: async ({ value }: StoredSetup<"processes">, { suche = "" }) =>
        forAssistant(
          needed(
            suche.startsWith(PREFIX)
              ? (await templatesFor()).find(
                  ({ origin }) => origin === suche.slice(PREFIX.length)
                )
              : value.processes.find(({ id: key }) => key === suche),
            "Diesen Ablauf gibt es nicht."
          )
        ),
      isRaw: true,
    },
    protokoll: {
      text: "was zuletzt gelaufen ist, in allen Projekten, `suche` ist die Kennung eines Ablaufs",
      route: runsRoute,
      at: ({ suche }) => ({
        path: "settings/processes/runs",
        query: { process: suche },
      }),
      pick: ({ runs }: { runs: ProcessRunView[] }) =>
        runs.map(({ steps, cards, ...run }) =>
          runShape({ ...run, steps: steps.slice(-3), cards })
        ),
    },
    haengt: {
      text: "Läufe, die nicht weiterkommen",
      route: runsRoute,
      at: () => ({
        path: "settings/processes/runs",
        query: { filter: "stuck" },
      }),
      pick: ({ runs }: { runs: ProcessRunView[] }) => runs.map(runShape),
    },
  },
});

/** What is switched off and needed in there, and what is not finished yet. */
async function warningsFor(process: Process, others: readonly string[]) {
  const keys = Array.from(
    new Set([
      ...triggerNeeds(process.trigger),
      ...allBlocks(process.blocks).flatMap(({ block }) => blockNeeds(block)),
    ])
  );
  const on = new Set<string>();
  for (const key of keys) if (await isFeatureOn(key)) on.add(key);
  const off = switchedOff(keys, (key) => on.has(key));
  const missing = process.isOn
    ? []
    : Object.values(processErrors(process, others));
  return {
    off: off.length
      ? say(
          `Dafür muss „${off.map((name) => say(name)).join(", ")}“ eingeschaltet sein.`
        )
      : "",
    missing: Array.from(new Set(missing))
      .map((text) => say(text))
      .join("\n"),
  };
}

export const changeProcess = proposeTool({
  name: "ablauf_aendern",
  description:
    "Karte mit dem ganzen Ablauf zum Ansehen: einen neuen Ablauf entwerfen, einen ändern, ein- oder ausschalten, entfernen oder alle anhalten. Für Wünsche wie „Wenn eine Anfrage für eine Wallbox kommt, fordere ein Foto vom Zählerkasten an und erinnere nach drei Tagen“. Zuerst ablaeufe_lesen (liste): Dort steht, wie ein Ablauf geschrieben wird und welche Vorlagen es gibt. Ein neuer ist immer ein Entwurf und ausgeschaltet; die Person prüft ihn und schaltet ihn selbst ein.",
  input: z.object({
    ablauf: z
      .string()
      .max(60)
      .describe("Kennung aus ablaeufe_lesen; ohne Angabe ein neuer Ablauf")
      .optional(),
    inhalt: z
      .record(z.string(), z.unknown())
      .describe("Nur was sich ändert, blocks immer vollständig")
      .optional(),
    an: z.boolean().describe("Ein- oder ausschalten").optional(),
    entfernen: z.boolean().optional(),
    alle_anhalten: z
      .boolean()
      .describe("true: alle Abläufe der Firma anhalten, false: wieder laufen")
      .optional(),
  }),
  status: "Entwirft den Ablauf …",
  async run(
    { ablauf, inhalt, an, entfernen, alle_anhalten },
    context: ToolContext
  ) {
    const { value: before, version } = await readRoute<
      StoredSetup<"processes">
    >(context, setupRoute, SETUP);
    const part = SETUP_PARTS.processes;
    const save = (wanted: ProcessSetup) => {
      const value = valid<ProcessSetup>(part.parse(wanted));
      const changes = differing(part.changes(before, value, [], say));
      if (!changes.length) throw new ToolError("Das ist schon so eingestellt.");
      return {
        changes,
        action: proposalAction("setup_processes", {}, { value, version }),
      };
    };
    const back = say(
      "Zurückstellen können Sie es auf der Seite „Einstellungen“ unter „Verlauf“."
    );

    if (alle_anhalten !== undefined) {
      const { changes, action } = save({ ...before, isPaused: alle_anhalten });
      return weighty({
        title: say(
          alle_anhalten
            ? "Alle Abläufe anhalten"
            : "Abläufe wieder laufen lassen"
        ),
        verb: say(alle_anhalten ? "Anhalten" : "Laufen lassen"),
        lines: changeLines(changes),
        meaning: {
          what: say(
            alle_anhalten
              ? "Nichts beginnt neu, und was läuft, wartet."
              : "Was gewartet hat, geht weiter."
          ),
          who: say("Betroffen sind alle Projekte der Firma."),
          undo: say("Sie können das jederzeit wieder umstellen."),
        },
        action,
      });
    }

    const old = ablauf
      ? needed(
          before.processes.find(({ id: key }) => key === ablauf),
          ablauf.startsWith(PREFIX)
            ? "Eine Vorlage bleibt, wie sie ist. Lies sie und leg damit einen neuen Ablauf an, ohne `ablauf`."
            : "Diesen Ablauf gibt es nicht."
        )
      : null;

    if (entfernen) {
      const gone = needed(old, "Nenn den Ablauf, der weg soll.");
      const { changes, action } = save({
        ...before,
        processes: before.processes.filter((process) => process !== gone),
      });
      return {
        ...weighty({
          title: say("Ablauf entfernen"),
          verb: say("Entfernen"),
          lines: changeLines(changes),
          meaning: {
            what: say(
              "Er beginnt nicht mehr. Was gerade läuft, läuft zu Ende."
            ),
            who: say("Betroffen sind alle Projekte der Firma."),
            undo: back,
          },
          action,
        }),
        twice: true as const,
      };
    }

    if (!old && !inhalt) {
      throw new ToolError("Ein neuer Ablauf braucht `inhalt`.");
    }
    const content = inhalt ?? {};
    if (!isObject(content)) throw new ToolError("`inhalt` ist ein Objekt.");
    const { process: wanted, lost } = processFromAssistant(
      {
        ...kept(content, before, PAGE),
        ...(an === undefined ? {} : { isOn: an }),
      },
      old,
      old?.id ??
        newKey("ablauf", new Set(before.processes.map(({ id: key }) => key)))
    );
    if (lost) {
      throw new ToolError(
        `${lost} Bausteine passen nicht: Art oder Angaben gibt es so nicht. Lies in ablaeufe_lesen (liste) nach, wie sie aussehen.`
      );
    }
    const { process, isAsked } = confirmedByCard(wanted);
    const { changes, action } = save({
      ...before,
      processes: old
        ? before.processes.map((entry) => (entry === old ? process : entry))
        : [...before.processes, process],
    });
    const [names, { off, missing }] = await Promise.all([
      namesFor([...before.processes, process], [process.blocks]),
      warningsFor(
        process,
        [...before.processes, process].map(({ id: key }) => key)
      ),
    ]);
    const onlySwitched = !inhalt;
    return {
      ...weighty({
        title: say(
          !old
            ? "Neuen Ablauf anlegen"
            : onlySwitched
              ? an
                ? "Ablauf einschalten"
                : "Ablauf ausschalten"
              : "Ablauf ändern"
        ),
        verb: say(
          old && onlySwitched
            ? an
              ? "Einschalten"
              : "Ausschalten"
            : "Speichern"
        ),
        lines: cardLines(
          ...(old
            ? changeLines(changes)
            : [
                { label: say("Name"), value: process.name },
                { label: say("Wofür"), value: process.note },
              ]),
          missing && {
            label: say("Vor dem Einschalten fehlt noch"),
            value: missing,
          },
          off && { label: say("Hinweis"), value: off },
          process.isOn &&
            processReachesCustomers(process) && {
              label: say("Wichtig"),
              value: say(
                "Dieser Ablauf schreibt Kunden von selbst an, ohne dass vorher jemand gefragt wird."
              ),
            }
        ),
        diagram: diagramOf(process, names, say),
        meaning: old
          ? {
              what: say(
                process.isOn
                  ? "Es gilt für alles, was ab jetzt beginnt. Was schon läuft, läuft nach der alten Fassung zu Ende."
                  : "Der Ablauf beginnt nicht von selbst, solange er ausgeschaltet ist."
              ),
              who: say("Betroffen sind alle Projekte, auf die er zutrifft."),
              undo: back,
            }
          : {
              what: say(
                "Er wird als Entwurf gespeichert und ist ausgeschaltet."
              ),
              who: say(
                "Es geschieht noch nichts. Er läuft erst, wenn Sie ihn unter „Einstellungen“, „Abläufe“ prüfen und einschalten."
              ),
              undo: say("Dort können Sie ihn auch ändern oder löschen."),
            },
        action,
      }),
      ...(isAsked ? { twice: true as const } : {}),
    };
  },
});

const DEEDS = {
  weiter: { do: "go", button: ["go", "retry"], title: "Nicht länger warten" },
  ueberspringen: {
    do: "skip",
    button: ["skip"],
    title: "Baustein überspringen",
  },
  anhalten: { do: "pause", button: ["pause"], title: "Ablauf anhalten" },
  fortsetzen: { do: "resume", button: ["resume"], title: "Ablauf fortsetzen" },
  zustimmen: { do: "yes", button: ["answer"], title: "Zustimmen" },
  ablehnen: { do: "no", button: ["answer"], title: "Nicht zustimmen" },
} as const satisfies Record<
  string,
  { do: string; button: readonly RunButton[]; title: string }
>;
type DeedWord = keyof typeof DEEDS;
const isDeed = (word: string): word is DeedWord =>
  Object.prototype.hasOwnProperty.call(DEEDS, word);

export const steerProcess = proposeTool({
  name: "ablauf_steuern",
  description:
    "Karte: in einem Projekt einen Ablauf starten, weiterlassen, einen Baustein überspringen, anhalten, fortsetzen, abbrechen, einer Frage des Ablaufs zustimmen oder nicht, einen Vorschlag daraus ausführen oder ablehnen, etwas zurücknehmen. Oder alles beenden, was von einem ausgeschalteten Ablauf noch läuft. Vorher ablaeufe_lesen (im_projekt).",
  input: z.object({
    anfrage,
    aktion: z.enum([
      "starten",
      ...(Object.keys(DEEDS) as [DeedWord, ...DeedWord[]]),
      "abbrechen",
      "vorschlag_ausfuehren",
      "vorschlag_ablehnen",
      "zuruecknehmen",
      "laufende_beenden",
    ]),
    ablauf: z
      .string()
      .max(60)
      .describe("Kennung des Ablaufs, bei starten und laufende_beenden")
      .optional(),
    lauf: id("Kennung des Laufs, bei allem anderen").optional(),
    vorschlag: z.string().max(60).optional(),
    baustein: z.string().max(60).describe("Bei zuruecknehmen").optional(),
    schluessel: z.string().max(60).describe("Bei zuruecknehmen").optional(),
  }),
  status: "Sieht nach, was läuft …",
  async run(
    { anfrage: named, aktion, ablauf, lauf, vorschlag, baustein, schluessel },
    context: ToolContext
  ) {
    if (aktion === "laufende_beenden") {
      const { value } = await readRoute<StoredSetup<"processes">>(
        context,
        setupRoute,
        SETUP
      );
      const process = needed(
        value.processes.find(({ id: key }) => key === ablauf),
        "Diesen Ablauf gibt es nicht."
      );
      return weighty({
        title: say("Laufende beenden"),
        verb: say("Beenden"),
        lines: [{ label: say("Ablauf"), value: process.name }],
        meaning: {
          what: say("Was von diesem Ablauf gerade läuft, endet sofort."),
          who: say("Betroffen sind alle Projekte, in denen er läuft."),
          undo: say("Was schon geschehen ist, bleibt. Zurück geht es nicht."),
        },
        action: proposalAction("processStop", { processId: process.id }),
      });
    }

    const submitId = submitOf(context, named);
    const { runs, startable, mayManage } = await readRoute<ProjectProcesses>(
      context,
      projectRoute,
      { path: `submits/${submitId}/processes`, params: { id: submitId } }
    );
    if (!mayManage) {
      throw new ToolError("Dafür braucht die Person Schreibrecht im Projekt.");
    }
    const project = await projectLine(context, submitId);

    if (aktion === "starten") {
      const process = needed(
        startable.find(({ id: key }) => key === ablauf),
        "Dieser Ablauf lässt sich hier gerade nicht starten."
      );
      return weighty({
        title: say("Ablauf starten"),
        verb: say("Starten"),
        lines: cardLines(
          project,
          { label: say("Ablauf"), value: process.name },
          { label: say("Wofür"), value: process.note }
        ),
        meaning: {
          what: say("Er beginnt sofort mit dem ersten Baustein."),
          who: say("Je nach Ablauf bekommen auch Kunden eine Nachricht."),
          undo: say("Sie können ihn im Projekt anhalten oder abbrechen."),
        },
        action: proposalAction(
          "processStart",
          { submitId },
          { processId: process.id }
        ),
      });
    }

    const run = needed(
      runs.find(({ _id }) => _id === lauf),
      "Diesen Lauf gibt es in dem Projekt nicht."
    );
    const at = { submitId, runId: run._id };
    const lines = cardLines(
      project,
      { label: say("Ablauf"), value: run.name },
      run.current && { label: say("Gerade"), value: say(run.current.words) },
      run.current?.question
        ? { label: say("Frage"), value: run.current.question }
        : null
    );
    if (isDeed(aktion)) {
      const deed = DEEDS[aktion];
      if (
        !run.buttons.some((button) =>
          (deed.button as readonly string[]).includes(button)
        )
      ) {
        throw new ToolError("Das geht bei diesem Lauf gerade nicht.");
      }
      return weighty({
        title: say(deed.title),
        verb: say("Ausführen"),
        lines,
        meaning: {
          what: say(
            aktion === "anhalten"
              ? "Er bleibt stehen, bis ihn jemand fortsetzt."
              : aktion === "ablehnen"
                ? "Der Ablauf geht dann nicht weiter."
                : "Danach kommt gleich der nächste Baustein dran."
          ),
          who: say("Betroffen ist nur dieses Projekt."),
          undo: say("Was danach geschieht, steht im Projekt unter „Abläufe“."),
        },
        action: proposalAction("processGoOn", at, { do: deed.do }),
      });
    }
    if (aktion === "abbrechen") {
      if (!run.buttons.includes("stop")) {
        throw new ToolError("Dieser Lauf ist schon zu Ende.");
      }
      return weighty({
        title: say("Ablauf abbrechen"),
        verb: say("Abbrechen"),
        lines,
        meaning: {
          what: say("Er endet sofort."),
          who: say("Betroffen ist nur dieses Projekt."),
          undo: say("Was schon geschehen ist, bleibt. Zurück geht es nicht."),
        },
        action: proposalAction("processEnd", at, { do: "stop" }),
      });
    }
    if (aktion === "zuruecknehmen") {
      const { text: done } = needed(
        run.steps
          .find(({ blockId }) => blockId === baustein)
          ?.deeds.find(({ key, mayUndo }) => key === schluessel && mayUndo),
        "Das lässt sich nicht zurücknehmen."
      );
      return weighty({
        title: say("Etwas zurücknehmen"),
        verb: say("Zurücknehmen"),
        lines: cardLines(
          project,
          { label: say("Ablauf"), value: run.name },
          { label: say("Zurücknehmen"), value: say(done) }
        ),
        meaning: {
          what: say("Was der Ablauf hier getan hat, ist danach wieder weg."),
          who: say("Betroffen ist nur dieses Projekt."),
          undo: say("Von selbst geschieht es nicht noch einmal."),
        },
        action: proposalAction("processUndo", at, {
          blockId: baustein,
          key: schluessel,
        }),
      });
    }
    const card = needed(
      run.cards.find(
        ({ id: key, state }) => key === vorschlag && state === "open"
      ),
      "Diesen Vorschlag gibt es nicht oder nicht mehr."
    );
    const isYes = aktion === "vorschlag_ausfuehren";
    return weighty({
      title: say(isYes ? "Vorschlag ausführen" : "Vorschlag ablehnen"),
      verb: say(isYes ? "Ausführen" : "Ablehnen"),
      lines: cardLines(
        project,
        { label: say("Ablauf"), value: run.name },
        { label: say("Vorschlag"), value: say(card.words) },
        card.lines.map(({ label, value }) => ({ label: say(label), value }))
      ),
      meaning: {
        what: say(
          isYes
            ? "Es geschieht in Ihrem Namen."
            : "Es geschieht nicht, und der Ablauf geht ohne weiter."
        ),
        who: say("Betroffen ist nur dieses Projekt."),
        undo: say("Ändern können Sie den Wortlaut nur im Projekt."),
      },
      action: proposalAction(
        "processCard",
        { ...at, cardId: card.id },
        { do: isYes ? "yes" : "no" }
      ),
    });
  },
});
