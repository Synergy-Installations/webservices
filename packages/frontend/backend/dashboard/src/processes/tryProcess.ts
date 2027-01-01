/**
 * „Probelauf“: walks through a process with a real project or with invented
 * data and says what would happen. Reads only: nothing is sent, changed or
 * written down, and waiting is over at once. What came of a „Warten“ or an
 * approval, the person chooses. Server only.
 *
 * What an earlier block would have changed is not there yet: conditions are
 * checked against the project as it is today.
 */
import { failed, memberAddress, valuesOf } from "../builder/ruleActions";
import { companyValues } from "../builder/ownText";
import { loadRuleProject, type RuleProject } from "../builder/ruleFacts";
import { RULE_PLACEHOLDERS } from "../builder/rules";
import { fillLine, plainText, type TextValues } from "../builder/textFormat";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import { say } from "../language/serverLanguage";
import { EVENT_LABELS, type EventName } from "../platform/eventNames";
import { formatDay, isDocumentId } from "../platform/inputs";
import { missingFor } from "../requests/missing";
import { askedPeople, loadProject } from "../requests/requestPeople";
import { freeDaysFor } from "../scheduling/daysForProject";
import {
  type ProjectOfServices,
  SERVICE_FIELDS,
} from "../services/serviceStore";
import {
  allowedWords,
  type AssistantBlock,
  type Block,
  blockWords,
  INPUT_PREFIX,
  listWords,
  type ProcessAction,
  type ProcessNames,
  RESULT_PLACEHOLDER,
} from "./blocks";
import { conditionsApply, projectState } from "./facts";
import { hasProject, type Process } from "./process";
import { findBlock, listsOf, nextAfter, enterList } from "./tree";
import { webhookValues } from "./webhookOut";

/** What the person said should come of a block, by its id. */
export type TryChoices = Readonly<Record<string, string>>;

export interface TryLine {
  blockId: string;
  kind: Block["kind"];
  words: string;
  /** What would happen, in a sentence. */
  text: string;
  /** The mail as it would go out. */
  detail: string;
  /** It would not work like this. */
  isProblem: boolean;
  /** What may come of it; one of them is assumed. */
  choices: { key: string; label: string }[];
  chosen: string;
}

export interface TryOutcome {
  /** Null: with invented data. */
  project: string | null;
  /** Would it begin here at all? Null: nobody can know. */
  starts: boolean | null;
  lines: TryLine[];
}

const SAMPLE: TextValues = Object.fromEntries(
  Object.entries(RULE_PLACEHOLDERS).map(([key, { sample }]) => [key, sample])
);

interface Trial {
  process: Process;
  submitId: string | null;
  project: RuleProject | null;
  values: TextValues;
  names: ProcessNames;
  now: Date;
}

type Preview = { text: string; detail?: string; isProblem?: boolean };
const problem = (text: string): Preview => ({ text, isProblem: true });

const dayCount = (days: number) => `${days} ${days === 1 ? "Tag" : "Tage"}`;

async function whoIsAsked(
  to: "customer" | "crew",
  { submitId, project }: Trial
): Promise<Preview | null> {
  if (!submitId) return null;
  if (to === "customer") {
    return project?.customerAddress
      ? null
      : problem(say("Vom Kunden gibt es keine E-Mail-Adresse."));
  }
  const stored = await loadProject(submitId);
  const { userIds } = stored
    ? await askedPeople({ submitId, to: "crew", toUserId: null }, stored)
    : { userIds: [] };
  return userIds.length
    ? null
    : problem(say("Im Montageteam ist in diesem Projekt noch niemand."));
}

/** What this action would do; the texts as they would read. */
async function preview(action: ProcessAction, trial: Trial): Promise<Preview> {
  const { submitId, project, values, names, now } = trial;
  const isReal = !!submitId;
  switch (action.kind) {
    case "mail": {
      if (action.to === "customer") {
        const nobody = await whoIsAsked("customer", trial);
        if (nobody) return nobody;
      }
      if (
        action.to === "person" &&
        isReal &&
        !(await memberAddress(action.personId))
      ) {
        return problem(say("Die Person gehört nicht mehr zur Firma."));
      }
      const mail = { ...values, ...(await companyValues()) };
      return {
        text: say(
          `Würde eine E-Mail senden: „${fillLine(action.subject, mail)}“`
        ),
        detail: plainText(action.body, mail),
      };
    }
    case "notify":
      return {
        text: say(`Würde Bescheid geben: ${fillLine(action.text, values)}`),
      };
    case "task":
      return project && !project.currentStepId
        ? problem(say("Das Projekt hat noch keinen Schritt für die Aufgabe."))
        : {
            text: say(
              `Würde im aktuellen Schritt eine Aufgabe anlegen: „${fillLine(action.title, values)}“`
            ),
          };
    case "taskFor":
      return {
        text: action.days
          ? say(
              `Würde eine Aufgabe anlegen, fällig in ${dayCount(action.days)}: „${fillLine(action.title, values)}“`
            )
          : say(
              `Würde eine Aufgabe anlegen: „${fillLine(action.title, values)}“`
            ),
        detail: fillLine(action.note, values),
      };
    case "addPerson":
      return {
        text: say(
          `Würde ${names.person?.(action.personId) ?? say("eine Person")} zum Projekt hinzufügen.`
        ),
      };
    case "setField":
      return {
        text: say(
          `Würde „${names.field?.(action.fieldId) ?? say("Eigenes Feld")}“ ausfüllen: ${names.fieldValue?.(action.fieldId, action.value) ?? String(action.value)}`
        ),
      };
    case "template":
      return {
        text: say(
          `Würde die Schritte aus „${names.template?.(action.templateKey) ?? "?"}“ anlegen, wenn es noch keine gibt.`
        ),
      };
    case "nextStep": {
      if (!submitId || !project) {
        return { text: say("Würde das Projekt einen Schritt weiter setzen.") };
      }
      const steps = await stepsOf(submitId);
      const index = steps.findIndex(({ id }) => id === project.currentStepId);
      const next = index >= 0 ? steps[index + 1] : undefined;
      return next
        ? { text: say(`Würde den Schritt „${next.title}“ setzen.`) }
        : problem(say("Nach dem aktuellen Schritt kommt keiner mehr."));
    }
    case "setStep": {
      const isThere =
        !submitId ||
        (await stepsOf(submitId)).some(
          ({ title }) =>
            title.trim().toLowerCase() === action.title.trim().toLowerCase()
        );
      return isThere
        ? { text: say(`Würde den Schritt „${action.title}“ setzen.`) }
        : problem(
            say(
              `Den Schritt „${action.title}“ gibt es in diesem Projekt nicht.`
            )
          );
    }
    case "request":
      return (
        (await whoIsAsked(action.to, trial)) ?? {
          text: say(
            action.to === "customer"
              ? `Würde vom Kunden anfordern: ${action.title}`
              : `Würde vom Montageteam anfordern: ${action.title}`
          ),
          detail: action.hint,
        }
      );
    case "requestMissing": {
      if (!submitId) {
        return {
          text: say("Würde anfordern, was für die Leistungen noch fehlt."),
        };
      }
      const missing = ((await missingFor(submitId)) ?? []).filter(
        ({ request, known }) => !known && request.to === action.to
      );
      if (!missing.length) {
        return { text: say("Es fehlt nichts. Würde nichts anfordern.") };
      }
      return (
        (await whoIsAsked(action.to, trial)) ?? {
          text: say("Würde anfordern, was noch fehlt:"),
          detail: missing.map(({ request }) => `• ${request.title}`).join("\n"),
        }
      );
    }
    case "askDay": {
      if (!submitId) {
        return { text: say("Würde freie Tage für die Montage vorschlagen.") };
      }
      const nobody = await whoIsAsked("customer", trial);
      if (nobody) return nobody;
      const submit = await Submit.findById(
        submitId,
        SERVICE_FIELDS
      ).lean<ProjectOfServices>();
      const days = submit
        ? await freeDaysFor(submit, {
            count: action.count,
            from: action.from,
            now,
          })
        : [];
      return days.length
        ? {
            text: say("Würde diese Tage vorschlagen:"),
            detail: days.map((day) => `• ${formatDay(day)}`).join("\n"),
          }
        : problem(say("Im Kalender ist gerade kein Tag frei."));
    }
    case "offerDraft":
      return { text: say("Würde einen Entwurf für das Angebot anlegen.") };
    case "startProcess":
      return {
        text: say(
          `Würde den Ablauf „${names.process?.(action.processId) ?? "?"}“ starten.`
        ),
      };
    case "webhook": {
      const sent = submitId ? await webhookValues(submitId, action.fields) : {};
      return {
        text: say("Würde dem anderen Programm diese Angaben senden:"),
        detail:
          Object.entries(sent)
            .map(([key, value]) => `${key}: ${value ?? "–"}`)
            .join("\n") || say("Nur Kennungen, keine Angaben."),
      };
    }
  }
}

const stepsOf = async (submitId: string) =>
  (
    await Step.find({ submitId }, "title order")
      .sort({ order: 1, _id: 1 })
      .lean<{ _id: unknown; title?: string }[]>()
  ).map(({ _id, title }) => ({ id: String(_id), title: title ?? "" }));

/** What the person can say that came of it, and what is assumed. */
function choicesOf(
  block: Block,
  names: ProcessNames
): { key: string; label: string }[] {
  switch (block.kind) {
    case "wait": {
      const { until, late } = block;
      return [
        ...(until.kind === "event"
          ? until.events.map((event) => ({
              key: event,
              label: say(EVENT_LABELS[event]),
            }))
          : [{ key: "come", label: say("Es geht gleich weiter") }]),
        ...(late
          ? [{ key: "late", label: listWords(block, "late", names, say) }]
          : []),
      ];
    }
    case "approval":
      return [
        { key: "yes", label: say("Ja") },
        { key: "no", label: say("Nein") },
      ];
    case "branch":
      return listsOf(block).map(({ key }) => ({
        key,
        label: listWords(block, key, names, say),
      }));
    case "assistant":
      return block.result === "choice"
        ? block.options.map((option) => ({ key: option, label: option }))
        : [];
    default:
      return [];
  }
}

const assistantText = (block: AssistantBlock): string =>
  say(`Claude würde das jetzt erledigen. ${allowedWords(block, say)}.`);

/** More would be an endless list, whatever the blocks are. */
const MAX_LINES = 60;

export async function tryProcess(
  process: Process,
  {
    submitId,
    choices,
    names,
    now = new Date(),
  }: {
    submitId: string | null;
    choices: TryChoices;
    names: ProcessNames;
    now?: Date;
  }
): Promise<TryOutcome | null> {
  const project = submitId ? await loadRuleProject(submitId, []) : null;
  if (submitId && (!project || !(await projectState(submitId)))) return null;
  const inputs = Object.fromEntries(
    process.inputs.map(({ key, name }) => [key, name])
  );
  const facts = {
    results: {} as Record<string, string>,
    event: null as EventName | null,
    inputs,
  };
  const trial: Trial = {
    process,
    submitId,
    project,
    names,
    now,
    values: {
      ...(project ? valuesOf(project) : SAMPLE),
      ...Object.fromEntries(
        Object.entries(inputs).map(([key, name]) => [INPUT_PREFIX + key, name])
      ),
    },
  };
  const isKnown = !!submitId || !hasProject(process.trigger);
  const outcome: TryOutcome = {
    project: project?.heading ?? null,
    starts:
      submitId || !hasProject(process.trigger)
        ? await conditionsApply(process.conditions, submitId, facts)
        : null,
    lines: [],
  };

  let id: string | null = process.blocks[0]?.id ?? null;
  while (id && outcome.lines.length < MAX_LINES) {
    const block: Block | null = findBlock(process.blocks, id);
    if (!block) break;
    const possible = choicesOf(block, names);
    const asked: string | undefined = possible.find(
      ({ key }) => key === choices[block.id]
    )?.key;
    let chosen: string = asked ?? possible[0]?.key ?? "";
    let what: Preview = { text: "" };
    let next: string | null = nextAfter(process.blocks, block.id);

    switch (block.kind) {
      case "action":
        what = await preview(block.action, trial).catch((error): Preview => {
          console.error("PROCESS_PREVIEW_FAILED", block.id, error);
          return {
            ...failed(say("Das lässt sich gerade nicht ansehen.")),
            isProblem: true,
          };
        });
        break;
      case "wait":
        what = {
          text: say("Würde warten. Im Probelauf geht es gleich weiter."),
        };
        facts.event =
          block.until.kind === "event" && chosen !== "late"
            ? (chosen as EventName)
            : null;
        if (chosen === "late") next = enterList(process.blocks, block, "late");
        break;
      case "branch": {
        if (!asked && isKnown) {
          // Without a project only the person can say which way.
          chosen = "else";
          for (const path of block.paths) {
            if (await conditionsApply(path.conditions, submitId, facts)) {
              chosen = `path:${path.id}`;
              break;
            }
          }
        }
        what = {
          text:
            asked || !isKnown
              ? say("Im Probelauf geht es diesen Weg weiter.")
              : say("So wie das Projekt heute ist, geht es diesen Weg weiter."),
        };
        next = enterList(process.blocks, block, chosen);
        break;
      }
      case "approval":
        what = { text: block.text };
        if (chosen === "no") next = enterList(process.blocks, block, "no");
        break;
      case "assistant":
        what = { text: assistantText(block), detail: block.instruction };
        if (block.result === "text") {
          chosen = choices[block.id] ?? "";
          trial.values = {
            ...trial.values,
            [RESULT_PLACEHOLDER]: chosen || say("(Text des Assistenten)"),
          };
        }
        facts.results[block.id] = chosen;
        break;
      case "end":
        what = { text: block.note || say("Der Ablauf ist fertig.") };
        next = null;
        break;
    }
    outcome.lines.push({
      blockId: block.id,
      kind: block.kind,
      words: blockWords(block, names, say),
      text: what.text,
      detail: what.detail ?? "",
      isProblem: !!what.isProblem,
      choices: possible,
      chosen,
    });
    id = next;
  }
  return outcome;
}

/** Only short texts by the id of a block. */
export function readTryChoices(value: unknown): TryChoices {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === "string" && entry[0].length <= 40
      )
      .slice(0, 60)
      .map(([id, text]) => [id, text.slice(0, 4_000)])
  );
}

export const readProjectId = (value: unknown): string | null =>
  isDocumentId(value) ? value : null;
