/**
 * The Vorlagen there are: those in the code, changed or not, and copies the
 * office made. Which one counts, what may be saved and what changed — pure.
 * Reading and saving: templateStore.ts.
 */
import { isObject, readText } from "../platform/inputs";
import { CLASSIC_TEMPLATE } from "./classicTemplate";
import { normalizeLabel } from "./normalizeLabel";
import { STANDARD_TEMPLATE } from "./stepTemplates";
import { STEP_PHASES } from "./stepTexts";
import {
  readStepCondition,
  TemplateDefinition,
  TemplateStepDefinition,
  TemplateTaskDefinition,
} from "./templateDefinition";

export const CODE_TEMPLATES: readonly TemplateDefinition[] = [
  STANDARD_TEMPLATE,
  CLASSIC_TEMPLATE,
];

export const TEMPLATE_LIMITS = {
  name: 100,
  description: 300,
  steps: 40,
  tasks: 50,
  title: 300,
  text: 500,
} as const;

/** What the office changes about a Vorlage. */
export type TemplateContent = Pick<
  TemplateDefinition,
  "name" | "description" | "steps"
>;

/** A Vorlage as it is stored. */
export interface StoredTemplate extends TemplateContent {
  key: string;
  /** Goes up with every save. */
  version: number;
}

export interface TemplateView extends TemplateDefinition {
  /** From the code, from the code and changed here, or made here. */
  origin: "code" | "changed" | "own";
  /** 0: nothing stored. For noticing that somebody else saved meanwhile. */
  version: number;
}

/**
 * Every Vorlage, the standard one first. Exactly one is the standard: the
 * chosen one, or the one of the code if the chosen one is gone.
 */
export function templatesFrom(
  stored: readonly StoredTemplate[],
  standardKey?: string | null,
  /** Those of the services the company has (services/shippedTemplates.ts). */
  ofServices: readonly TemplateDefinition[] = []
): TemplateView[] {
  const byKey = new Map(stored.map((template) => [template.key, template]));
  const code = [...CODE_TEMPLATES, ...ofServices];
  const isCode = (key: string) => code.some((t) => t.key === key);
  const all: TemplateView[] = [
    ...code.map((template): TemplateView => {
      const changed = byKey.get(template.key);
      return changed
        ? { ...changed, isStandard: false, origin: "changed" }
        : { ...template, isStandard: false, origin: "code", version: 0 };
    }),
    ...stored
      .filter((template) => !isCode(template.key))
      .map(
        (template): TemplateView => ({
          ...template,
          isStandard: false,
          origin: "own",
        })
      ),
  ];
  const chosen = all.find((template) => template.key === standardKey) ?? all[0];
  return [
    { ...chosen, isStandard: true },
    ...all.filter((template) => template !== chosen),
  ];
}

/** The one new Anfragen get; the first, whatever the list says. */
export const standardOf = <T extends TemplateDefinition>(
  templates: readonly T[]
): T => templates.find((template) => template.isStandard) ?? templates[0];

/** "Netz & Förderung" → "netz-forderung" */
const slugOf = (title: string): string =>
  normalizeLabel(title)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "schritt";

const KEY_PATTERN = /^[a-z0-9-]{1,80}$/;

function parseTask(value: unknown): TemplateTaskDefinition | null {
  if (!isObject(value)) return null;
  const title = readText(value.title);
  if (!title) return null;
  return {
    title,
    when: readStepCondition(value.when),
    needsPhoto: value.needsPhoto === true,
  };
}

/**
 * Checks what the page sent. Empty tasks are left out; everything else that
 * does not fit is named, by the number of the step.
 */
export function parseTemplate(
  body: unknown
): { value: TemplateContent } | { error: string } {
  if (!isObject(body)) return { error: "Bitte die Eingaben prüfen." };
  const name = readText(body.name);
  if (!name) return { error: "Die Vorlage braucht einen Namen." };
  if (name.length > TEMPLATE_LIMITS.name) {
    return { error: "Der Name der Vorlage ist zu lang." };
  }
  const sent = Array.isArray(body.steps) ? body.steps : [];
  if (!sent.length) {
    return { error: "Die Vorlage braucht mindestens einen Schritt." };
  }
  if (sent.length > TEMPLATE_LIMITS.steps) {
    return { error: `Höchstens ${TEMPLATE_LIMITS.steps} Schritte.` };
  }

  const steps: TemplateStepDefinition[] = [];
  const keys = new Set<string>();
  const titles = new Set<string>();
  for (let index = 0; index < sent.length; index++) {
    const value: unknown = sent[index];
    const at = `Schritt ${index + 1}`;
    if (!isObject(value)) return { error: `${at}: Bitte prüfen.` };
    const title = readText(value.title);
    if (!title) return { error: `${at} braucht einen Namen.` };
    if (title.length > TEMPLATE_LIMITS.title) {
      return { error: `${at}: Der Name ist zu lang.` };
    }
    const label = normalizeLabel(title);
    if (titles.has(label)) {
      return { error: `„${title}“ kommt doppelt vor. Jeder Name nur einmal.` };
    }
    titles.add(label);

    const tasks = (Array.isArray(value.tasks) ? value.tasks : [])
      .map(parseTask)
      .filter((task): task is TemplateTaskDefinition => task !== null);
    if (tasks.length > TEMPLATE_LIMITS.tasks) {
      return {
        error: `„${title}“ hat zu viele Aufgaben, höchstens ${TEMPLATE_LIMITS.tasks}.`,
      };
    }
    if (tasks.some((task) => task.title.length > TEMPLATE_LIMITS.title)) {
      return { error: `Eine Aufgabe bei „${title}“ ist zu lang.` };
    }
    const isOpen = (entry: unknown) =>
      isObject(entry) && isObject(entry.when) && !readStepCondition(entry.when);
    if (isOpen(value) || (value.tasks as unknown[] | undefined)?.some(isOpen)) {
      return {
        error: `„${title}“: Bitte bei der Bedingung Feld und Wert wählen.`,
      };
    }
    const meaning = readText(value.meaning);
    const customer = readText(value.customer);
    if (
      meaning.length > TEMPLATE_LIMITS.text ||
      customer.length > TEMPLATE_LIMITS.text
    ) {
      return { error: `Ein Text für Kunden bei „${title}“ ist zu lang.` };
    }

    const wanted = readText(value.key);
    const base = KEY_PATTERN.test(wanted) ? wanted : slugOf(title);
    let key = base;
    for (let n = 2; keys.has(key); n++) key = `${base}-${n}`;
    keys.add(key);

    const phase = value.phase;
    steps.push({
      key,
      title,
      when: readStepCondition(value.when),
      tasks,
      phase:
        typeof phase === "number" &&
        Number.isInteger(phase) &&
        phase >= 0 &&
        phase < STEP_PHASES.length
          ? phase
          : null,
      meaning,
      customer,
      informCustomer: value.informCustomer === true,
    });
  }
  return {
    value: {
      name,
      description: readText(body.description).slice(
        0,
        TEMPLATE_LIMITS.description
      ),
      steps,
    },
  };
}

const taskLine = (task: TemplateTaskDefinition): string => task.title;

/**
 * What changed, for the Änderungsprotokoll: the names of the steps if they
 * changed, and the tasks and texts of each step that changed.
 */
export function templateChanges(
  before: TemplateContent | null,
  after: TemplateContent | null
): { key: string; before: unknown; after: unknown }[] {
  const changes: { key: string; before: unknown; after: unknown }[] = [];
  const add = (key: string, old: unknown, next: unknown) => {
    if (JSON.stringify(old) !== JSON.stringify(next)) {
      changes.push({ key, before: old, after: next });
    }
  };
  add("Name", before?.name ?? null, after?.name ?? null);
  add(
    "Schritte",
    before?.steps.map((step) => step.title) ?? null,
    after?.steps.map((step) => step.title) ?? null
  );
  if (!before || !after) return changes;
  for (const step of after.steps) {
    const old = before.steps.find((entry) => entry.key === step.key);
    if (!old) continue;
    add(
      `Aufgaben „${step.title}“`,
      old.tasks.map(taskLine),
      step.tasks.map(taskLine)
    );
    add(`Text „${step.title}“`, old.meaning, step.meaning);
    add(`Hinweis für Kunden „${step.title}“`, old.customer, step.customer);
    add(
      `Kunden informieren „${step.title}“`,
      old.informCustomer,
      step.informCustomer
    );
  }
  return changes;
}
