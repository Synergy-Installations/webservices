/**
 * „Abläufe“: what a company does over and over, from what sets it off to
 * what it does, block by block. Pure, for the server and the browser. What
 * runs it: engine.ts.
 *
 * Stored like every other part a company sets up (builder/setupParts.ts), so
 * there is a „Verlauf“, and it goes along in the package. A run keeps a copy
 * of the version it began with.
 */
import {
  conditionWords,
  readCondition,
  type RuleCondition,
  WEEKDAYS,
  type Weekday,
  whenErrors,
} from "../builder/rules";
import { asWritten, type Translate } from "../language/translate";
import { EVENT_LABELS, type EventName } from "../platform/eventNames";
import type { NamedChange } from "../platform/features";
import { isObject, readNumber, readText } from "../platform/inputs";
import {
  allowedWords,
  type AssistantBlock,
  type Block,
  blockError,
  blockWords,
  isBlockId,
  PROCESS_LIMITS,
  type ProcessNames,
  readBlocks,
  reachesCustomers,
} from "./blocks";
import { allBlocks, aroundBlock, listsOf, withLists } from "./tree";

export type ProcessTrigger =
  | { kind: "event"; event: EventName }
  /** Somebody presses a button in the project. */
  | { kind: "manual" }
  | {
      kind: "schedule";
      every: "day" | "week";
      weekday: Weekday;
      /** For each open project, or once for the company. */
      each: "project" | "company";
    }
  /** Another program calls an address of its own (hookStore.ts). */
  | { kind: "webhook"; each: "project" | "company" };

export const PROCESS_TRIGGERS: Record<ProcessTrigger["kind"], string> = {
  event: "wenn etwas passiert",
  manual: "wenn jemand ihn im Projekt startet",
  schedule: "jeden Tag oder jede Woche",
  webhook: "wenn ein anderes Programm sich meldet",
};

/** Something a webhook brings along. */
export interface ProcessInput {
  /** In texts: {{angabe.<key>}} */
  key: string;
  name: string;
  /** Where it stands in what is sent: „lead.source“. */
  from: string;
}

export interface Process {
  id: string;
  name: string;
  /** What it is good for, for the list. */
  note: string;
  isOn: boolean;
  /** „Entwurf, bitte prüfen“, until it was switched on once. */
  isDraft: boolean;
  /** Counts up with every change of what it does; set by the server. */
  version: number;
  /** Which of the shipped ones it was made from; "" = none. */
  origin: string;
  trigger: ProcessTrigger;
  /** All of them have to be true. */
  conditions: RuleCondition[];
  inputs: ProcessInput[];
  blocks: Block[];
}

export interface ProcessSetup {
  /** „Alle Abläufe anhalten“ */
  isPaused: boolean;
  processes: Process[];
}

export const hasProject = (trigger: ProcessTrigger): boolean =>
  !("each" in trigger) || trigger.each === "project";

// --- Reading -------------------------------------------------------------

const KEY = /^[a-z0-9][a-z0-9_]{0,29}$/;
const PATH = /^[\w-]+(\.[\w-]+){0,5}$/;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const line = (value: unknown, max: number): string =>
  readText(value).replace(/\s+/g, " ").slice(0, max);
const isKeyOf = <T extends object>(object: T, key: unknown): key is keyof T =>
  (typeof key === "string" || typeof key === "number") &&
  Object.prototype.hasOwnProperty.call(object, key);

export function readProcessTrigger(value: unknown): ProcessTrigger {
  const input = isObject(value) ? value : {};
  const each = input.each === "company" ? "company" : "project";
  switch (input.kind) {
    case "manual":
      return { kind: "manual" };
    case "schedule": {
      const weekday = Number(input.weekday);
      return {
        kind: "schedule",
        every: input.every === "day" ? "day" : "week",
        weekday: isKeyOf(WEEKDAYS, weekday) ? weekday : 1,
        each,
      };
    }
    case "webhook":
      return { kind: "webhook", each };
    default:
      return {
        kind: "event",
        event: isKeyOf(EVENT_LABELS, input.event)
          ? input.event
          : "submitCreated",
      };
  }
}

/** „Quelle der Anfrage“ → „quelle_der_anfrage“, free among `taken`. */
export function inputKeyFor(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "angabe";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

function readInputs(value: unknown): ProcessInput[] {
  const keys = new Set<string>();
  return list(value)
    .slice(0, PROCESS_LIMITS.inputs)
    .flatMap((entry): ProcessInput[] => {
      if (!isObject(entry)) return [];
      const { key } = entry;
      if (typeof key !== "string" || !KEY.test(key) || keys.has(key)) return [];
      keys.add(key);
      return [
        {
          key,
          name: line(entry.name, PROCESS_LIMITS.option),
          from: readText(entry.from).slice(0, 120),
        },
      ];
    });
}

function readProcess(
  value: unknown
): { process: Process; lost: number } | null {
  if (!isObject(value) || !isBlockId(value.id)) return null;
  const trigger = readProcessTrigger(value.trigger);
  const { blocks, lost } = readBlocks(value.blocks);
  const version = readNumber(value.version);
  return {
    lost,
    process: {
      id: value.id,
      name: line(value.name, PROCESS_LIMITS.name + 1),
      note: line(value.note, PROCESS_LIMITS.text),
      isOn: value.isOn === true,
      isDraft: value.isDraft === true,
      version: version && version > 0 ? Math.round(version) : 1,
      origin: isBlockId(value.origin) ? value.origin : "",
      trigger,
      conditions: list(value.conditions)
        .slice(0, PROCESS_LIMITS.conditions)
        .flatMap((entry) => readCondition(entry) ?? []),
      inputs: trigger.kind === "webhook" ? readInputs(value.inputs) : [],
      blocks,
    },
  };
}

/** As the server will read it, for the checks on the page. */
export const asRead = (process: Process): Process =>
  readProcess(process)?.process ?? process;

// --- From outside --------------------------------------------------------

const MAX_INPUT = 500;

/** „data.source“ in what was sent; only plain values. */
export function valueAt(body: unknown, path: string): string {
  let current: unknown = body;
  for (const part of path.split(".")) {
    if (
      !current ||
      typeof current !== "object" ||
      !Object.prototype.hasOwnProperty.call(current, part)
    ) {
      return "";
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ||
    typeof current === "number" ||
    typeof current === "boolean"
    ? String(current)
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, MAX_INPUT)
    : "";
}

export const inputsFrom = (
  { inputs }: Pick<Process, "inputs">,
  body: unknown
): Record<string, string> =>
  Object.fromEntries(inputs.map(({ key, from }) => [key, valueAt(body, from)]));

// --- What is missing -----------------------------------------------------

/** Assistants whose answer is there when this block is reached. */
export function assistantsBefore(
  blocks: readonly Block[],
  id: string
): AssistantBlock[] {
  const way = aroundBlock(blocks, id);
  if (!way) return [];
  const found: AssistantBlock[] = [];
  let current: readonly Block[] = blocks;
  for (const stop of [...way.map(({ block }) => block.id), id]) {
    const index = current.findIndex((block) => block.id === stop);
    for (const block of current.slice(0, index)) {
      // Inside a way one may not have come along.
      if (block.kind === "assistant") found.push(block);
    }
    const around = way.find(({ block }) => block.id === stop);
    current =
      (around &&
        listsOf(around.block).find(({ key }) => key === around.key)?.blocks) ||
      [];
  }
  return found;
}

/**
 * What is missing, by „name“, „trigger“, „conditions.0“, „inputs.0“,
 * „blocks“, or the id of the block it is about.
 */
export function processErrors(
  process: Process,
  /** Ids of all processes of the company. */
  others?: readonly string[]
): Record<string, string> {
  const isAboutProject = hasProject(process.trigger);
  const errors: Record<string, string> = isAboutProject
    ? whenErrors({
        trigger: { kind: "event", event: "submitCreated" },
        conditions: process.conditions,
      })
    : {};
  if (!isAboutProject && process.conditions.length) {
    errors["conditions.0"] =
      "Ohne Projekt gibt es nichts, wonach der Ablauf sehen kann.";
  }
  if (!process.name) errors.name = "Bitte einen Namen eintragen.";
  else if (process.name.length > PROCESS_LIMITS.name) {
    errors.name = `Bitte höchstens ${PROCESS_LIMITS.name} Zeichen.`;
  }
  process.inputs.forEach(({ name, from }, index) => {
    if (!name || !from) {
      errors[`inputs.${index}`] = "Bitte Name und Fundort eintragen.";
    } else if (!PATH.test(from)) {
      errors[`inputs.${index}`] =
        "Der Fundort besteht aus Wörtern mit Punkten dazwischen, zum Beispiel data.source.";
    }
  });
  if (!process.blocks.length) {
    errors.blocks = "Bitte mindestens einen Baustein hinzufügen.";
  }
  const all = allBlocks(process.blocks);
  for (const { block } of all) {
    const error = blockError(block, {
      id: process.id,
      hasProject: isAboutProject,
      inputs: process.inputs.map(({ key }) => key),
      before: assistantsBefore(process.blocks, block.id),
      others,
    });
    if (error) errors[block.id] = error;
  }
  for (const list of [
    process.blocks,
    ...all.flatMap(({ block }) => listsOf(block).map(({ blocks }) => blocks)),
  ]) {
    const end = list.findIndex(({ kind }) => kind === "end");
    const after = end >= 0 ? list[end + 1] : undefined;
    if (after) {
      errors[after.id] ??= "Nach „Ende“ kommt dieser Baustein nie dran.";
    }
  }
  return errors;
}

/** Who starts whom. A circle would never stop. */
function circleAmong(processes: readonly Process[]): Process | null {
  const startedBy = (process: Process): string[] =>
    allBlocks(process.blocks).flatMap(({ block }) =>
      block.kind === "action" && block.action.kind === "startProcess"
        ? [block.action.processId]
        : []
    );
  const byId = new Map(processes.map((process) => [process.id, process]));
  const comesBack = (start: Process): boolean => {
    const seen = new Set<string>();
    const waiting = startedBy(start);
    while (waiting.length) {
      const id = waiting.pop() as string;
      if (id === start.id) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const next = byId.get(id);
      if (next) waiting.push(...startedBy(next));
    }
    return false;
  };
  return processes.find(comesBack) ?? null;
}

/** Tolerant: a process that is not complete stays, but does not run. */
export function readProcessSetup(stored: unknown): ProcessSetup {
  const input = isObject(stored) ? stored : {};
  const ids = new Set<string>();
  const processes = list(input.processes)
    .slice(0, PROCESS_LIMITS.processes)
    .flatMap((value) => {
      const read = readProcess(value);
      if (!read || ids.has(read.process.id)) return [];
      ids.add(read.process.id);
      return [
        // Something it did is not there any more: better not at all.
        read.lost ? { ...read.process, isOn: false } : read.process,
      ];
    });
  return {
    isPaused: input.isPaused === true,
    processes: processes.map((process) =>
      process.isOn && Object.keys(processErrors(process)).length
        ? { ...process, isOn: false }
        : process
    ),
  };
}

const CIRCLE = "Diese Abläufe starten einander im Kreis.";

/** Errors by „<id>.<block>“. A switched off process may be unfinished. */
export function parseProcessSetup(
  body: unknown
): { value: ProcessSetup } | { errors: Record<string, string> } {
  const all =
    isObject(body) && Array.isArray(body.processes) ? body.processes : null;
  if (!all) return { errors: { processes: "Bitte die Eingaben prüfen." } };
  if (all.length > PROCESS_LIMITS.processes) {
    return {
      errors: { processes: `Höchstens ${PROCESS_LIMITS.processes} Abläufe.` },
    };
  }
  const errors: Record<string, string> = {};
  const ids = new Set<string>();
  const processes = all.flatMap((value) => {
    const read = readProcess(value);
    if (!read || ids.has(read.process.id)) {
      errors.processes = "Ein Ablauf passt nicht mehr. Bitte neu laden.";
      return [];
    }
    const { process, lost } = read;
    ids.add(process.id);
    if (lost) {
      errors[`${process.id}.blocks`] =
        `Ein Ablauf hat höchstens ${PROCESS_LIMITS.blocks} Bausteine, ${PROCESS_LIMITS.depth} Ebenen tief.`;
    }
    return [process];
  });
  for (const process of processes) {
    for (const [field, message] of Object.entries(
      processErrors(process, Array.from(ids))
    )) {
      if (process.isOn || field === "name") {
        errors[`${process.id}.${field}`] ??= message;
      }
    }
  }
  const circle = circleAmong(processes.filter(({ isOn }) => isOn));
  if (circle) errors[`${circle.id}.blocks`] ??= CIRCLE;
  return Object.keys(errors).length
    ? { errors }
    : {
        value: {
          isPaused: isObject(body) && body.isPaused === true,
          processes,
        },
      };
}

/** What it does, without what only the list shows. */
const contentOf = ({ trigger, conditions, inputs, blocks }: Process) =>
  JSON.stringify({ trigger, conditions, inputs, blocks });

/** Versions count up by themselves; whatever was on once is no draft. */
export const withVersions = (
  before: ProcessSetup,
  after: ProcessSetup
): ProcessSetup => ({
  ...after,
  processes: after.processes.map((process) => {
    const old = before.processes.find(({ id }) => id === process.id);
    return {
      ...process,
      isDraft: process.isDraft && !process.isOn,
      version: !old
        ? 1
        : contentOf(old) === contentOf(process)
          ? old.version
          : old.version + 1,
    };
  }),
});

/** An old version comes back switched off: somebody should look first. */
export const restoredProcesses = (
  here: ProcessSetup,
  old: ProcessSetup
): ProcessSetup => ({
  isPaused: here.isPaused,
  processes: old.processes.map((process) => {
    const now = here.processes.find(({ id }) => id === process.id);
    return now && contentOf(now) === contentOf(process)
      ? { ...process, isOn: now.isOn }
      : { ...process, isOn: false };
  }),
});

const blockForOthers = (block: Block): Block => {
  const inner = withLists(block, (blocks) => blocks.map(blockForOthers));
  switch (inner.kind) {
    case "action": {
      const { action } = inner;
      return {
        ...inner,
        action: {
          ...action,
          ...("personId" in action ? { personId: "" } : {}),
          ...("confirmed" in action ? { confirmed: false } : {}),
          // An address may hold a key, and it is the one of this company.
          ...(action.kind === "webhook" ? { url: "" } : {}),
        } as typeof action,
      };
    }
    case "branch":
      return {
        ...inner,
        paths: inner.paths.map((path) => ({
          ...path,
          conditions: path.conditions.map((condition) =>
            condition.kind === "person"
              ? { ...condition, personId: "" }
              : condition
          ),
        })),
      };
    case "approval":
      return { ...inner, personId: "" };
    case "assistant":
      // Whoever takes it over ticks for themselves what it may do.
      return { ...inner, allowed: [], confirmed: false };
    default:
      return inner;
  }
};

/** For another company: without people, addresses and rights, and off. */
export const processesForOthers = ({
  processes,
}: ProcessSetup): ProcessSetup => ({
  isPaused: false,
  processes: processes.map((process) => ({
    ...process,
    isOn: false,
    isDraft: true,
    version: 1,
    conditions: process.conditions.map((condition) =>
      condition.kind === "person" ? { ...condition, personId: "" } : condition
    ),
    blocks: process.blocks.map(blockForOthers),
  })),
});

/** Does anything of it reach customers without a person in between? */
export const processReachesCustomers = ({
  blocks,
}: Pick<Process, "blocks">): boolean =>
  allBlocks(blocks).some(({ block }) => reachesCustomers(block));

export const usesAssistant = ({ blocks }: Pick<Process, "blocks">): boolean =>
  allBlocks(blocks).some(({ block }) => block.kind === "assistant");

// --- In words ------------------------------------------------------------

export function processTriggerWords(
  trigger: ProcessTrigger,
  t: Translate = asWritten
): string {
  switch (trigger.kind) {
    case "event":
      return t(`Wenn das passiert: „${EVENT_LABELS[trigger.event]}“`);
    case "manual":
      return t("Wenn jemand ihn im Projekt startet");
    case "schedule": {
      const when =
        trigger.every === "day"
          ? t("Jeden Tag")
          : t(`Jeden ${WEEKDAYS[trigger.weekday]}`);
      return trigger.each === "project"
        ? t(`${when}, für jedes offene Projekt`)
        : when;
    }
    case "webhook":
      return t("Wenn ein anderes Programm sich meldet");
  }
}

/** „Wenn …, wenn die Leistung „Wallbox“ ist“ */
export const startWords = (
  { trigger, conditions }: Pick<Process, "trigger" | "conditions">,
  names: ProcessNames = {},
  t: Translate = asWritten
): string =>
  processTriggerWords(trigger, t) +
  (conditions.length
    ? `. ${t("Nur wenn")}: ${conditions
        .map((condition) => conditionWords(condition, names, t))
        .join(` ${t("und")} `)}`
    : "");

/** For the Änderungsprotokoll: everything in it, one line each. */
export const processLines = (
  process: Process,
  names: ProcessNames = {},
  t: Translate = asWritten
): string[] => [
  startWords(process, names, t),
  ...allBlocks(process.blocks).map(
    ({ block, depth }) =>
      "– ".repeat(depth) +
      blockWords(block, names, t) +
      (block.kind === "assistant" ? `: ${allowedWords(block, t)}` : "")
  ),
];

export function processChanges(
  before: ProcessSetup,
  after: ProcessSetup,
  t: Translate = asWritten
): NamedChange[] {
  const names: ProcessNames = {
    process: (id) =>
      [...after.processes, ...before.processes].find(
        (process) => process.id === id
      )?.name,
  };
  const nameOf = (process: Process) => `Ablauf „${process.name}“`;
  const wordsOf = (process: Process) =>
    processLines(process, names, t).join("; ");
  const changes: NamedChange[] = [];
  if (before.isPaused !== after.isPaused) {
    changes.push({
      key: "Alle Abläufe angehalten",
      before: before.isPaused,
      after: after.isPaused,
    });
  }
  for (const process of after.processes) {
    const old = before.processes.find(({ id }) => id === process.id);
    if (
      !old ||
      contentOf(old) !== contentOf(process) ||
      old.name !== process.name ||
      old.note !== process.note
    ) {
      const [was, is] = [old ? wordsOf(old) : null, wordsOf(process)];
      changes.push({
        key: nameOf(process),
        before: was,
        // A text or an instruction: the lines do not say it.
        after: was === is ? `${is}; ${t("Texte geändert")}` : is,
      });
    }
    if ((old?.isOn ?? false) !== process.isOn) {
      changes.push({
        key: `${nameOf(process)}: eingeschaltet`,
        before: old?.isOn ?? false,
        after: process.isOn,
      });
    }
  }
  for (const process of before.processes) {
    if (!after.processes.some(({ id }) => id === process.id)) {
      changes.push({
        key: nameOf(process),
        before: wordsOf(process),
        after: null,
      });
    }
  }
  return changes;
}

export const newProcess = (id: string): Process => ({
  id,
  name: "",
  note: "",
  isOn: false,
  isDraft: false,
  version: 1,
  origin: "",
  trigger: { kind: "event", event: "submitCreated" },
  conditions: [],
  inputs: [],
  blocks: [],
});
