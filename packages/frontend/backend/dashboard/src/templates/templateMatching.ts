/**
 * The Vorlage of an Anfrage — pure helpers, no database.
 *
 * submitScopeOf reads what an Anfrage asks for from its answers (see
 * stepTemplates.ts); buildStepTemplate turns that into steps. A step counts
 * as there if the Anfrage has a step with the same title (case and accents
 * do not matter).
 *
 * Creating steps adds only the chosen ones that are missing, each right
 * before the next step of the Vorlage the Anfrage already has, else at the
 * end. So adding steps later keeps the order of the work.
 */
import { adviserProductOf } from "../adviser/submitForm";
import {
  AUTO_APPLY_STEP_TEMPLATES,
  buildStepTemplate,
  COMPONENT_KEYS,
  COMPONENT_OPTIONS,
  ComponentKey,
  EXTRA_WORK_ALIASES,
  HANDOVER_LEVELS,
  HANDOVER_OPTIONS,
  HandoverKey,
  SPECIAL_GROUND_ALIASES,
  STEP_KEYS,
  STEP_TITLES,
  StepKey,
  SubmitScope,
  TemplateStep,
} from "./stepTemplates";
import { manualEntryOf, manualServices } from "../submits/manualSubmit";

/** Lower case, without accents, "ß" as "ss", single spaces. */
export function normalizeLabel(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim();
}

/** Entries of a plain object or of a Map (Mongoose keeps answers in Maps). */
function entriesOf(value: unknown): [string, unknown][] {
  if (value instanceof Map) return Array.from(value.entries());
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>);
  }
  return [];
}

/** Form uids of the funnel questions the scope is read from. */
const QUESTION_UIDS = {
  handover: "interested-products-schnittstelle",
  components: "interested-products-komponenten",
  ground: "interested-products-dachtyp",
} as const;
type Question = keyof typeof QUESTION_UIDS;

/**
 * The options picked in the answers of an Anfrage, per question. A question
 * is known by the uid of its form (the same in every version of the funnel),
 * because some options, like "Speicher", stand in two questions.
 */
export function pickedOptions(
  submit: { data?: unknown } | null | undefined
): Record<Question, string[]> {
  const picked: Record<Question, string[]> = {
    handover: [],
    components: [],
    ground: [],
  };
  const questions = Object.keys(QUESTION_UIDS) as Question[];
  for (const [, page] of entriesOf(submit?.data)) {
    const forms = (page as { form?: unknown } | null)?.form;
    for (const [, form] of entriesOf(forms)) {
      const entry = form as {
        uid?: unknown;
        selected?: { selectedOptions?: unknown };
      } | null;
      if (!entry || typeof entry.uid !== "string") continue;
      const uid = entry.uid;
      const question = questions.find((key) =>
        uid.startsWith(QUESTION_UIDS[key])
      );
      const options = entry.selected?.selectedOptions;
      if (!question || !Array.isArray(options)) continue;
      for (const option of options) {
        if (typeof option === "string" && option.trim()) {
          picked[question].push(option.trim());
        }
      }
    }
  }
  return picked;
}

const matches = (labels: Set<string>, aliases: readonly string[]) =>
  aliases.some((alias) => labels.has(normalizeLabel(alias)));

/**
 * What an Anfrage asks for: the farthest "Schnittstelle" picked, the
 * components (from the funnel and from an Anfrage entered by hand),
 * "Zusatzarbeiten" and an unusual mounting ground.
 */
export function submitScopeOf(
  submit: { data?: unknown; manual?: unknown } | null | undefined
): SubmitScope {
  const picked = pickedOptions(submit);
  const handover = new Set(picked.handover.map(normalizeLabel));
  const components = new Set(
    [...picked.components, ...manualServices(submit)].map(normalizeLabel)
  );
  const ground = new Set(picked.ground.map(normalizeLabel));

  const reached = HANDOVER_LEVELS.filter((key) =>
    matches(handover, HANDOVER_OPTIONS[key].aliases)
  );
  const advice = adviserProductOf(submit?.data);
  return {
    ...(advice ? { advice } : {}),
    handover: reached.length ? reached[reached.length - 1] : null,
    components: COMPONENT_KEYS.filter((key) =>
      matches(components, COMPONENT_OPTIONS[key].aliases)
    ),
    extraWork: matches(handover, EXTRA_WORK_ALIASES),
    specialGround: matches(ground, SPECIAL_GROUND_ALIASES),
  };
}

/** Whether the answers say anything the Vorlage is built from. */
export const scopeIsKnown = (scope: SubmitScope): boolean =>
  !!scope.advice ||
  !!scope.handover ||
  scope.components.length > 0 ||
  scope.extraWork ||
  scope.specialGround;

export const handoverLabel = (key: HandoverKey): string =>
  HANDOVER_OPTIONS[key].label;
export const componentLabel = (key: ComponentKey): string =>
  COMPONENT_OPTIONS[key].label;

export interface TemplateStepRow extends TemplateStep {
  /** The Anfrage has a step with this title already. */
  exists: boolean;
}

/** The steps of the Vorlage of an Anfrage, each marked if it is there. */
export function compareWithSteps(
  template: readonly TemplateStep[],
  stepTitles: readonly unknown[]
): TemplateStepRow[] {
  const existing = new Set(stepTitles.map(normalizeLabel).filter(Boolean));
  return template.map((step) => ({
    ...step,
    exists: existing.has(normalizeLabel(step.title)),
  }));
}

/**
 * The steps a new Anfrage gets, while AUTO_APPLY_STEP_TEMPLATES is on: the
 * proposed ones. An Anfrage entered by hand that names nothing the Vorlage
 * is built from gets none: there the office chooses.
 */
export function templateStepsForNewSubmit(submit: {
  data?: unknown;
  manual?: unknown;
}): TemplateStep[] {
  if (!AUTO_APPLY_STEP_TEMPLATES) return [];
  const scope = submitScopeOf(submit);
  if (!scopeIsKnown(scope) && manualEntryOf(submit)) return [];
  return buildStepTemplate(scope).filter((step) => step.proposed);
}

/** Text of a step as the step editor stores it (TipTap JSON): a list. */
export interface StepDescription {
  type: "doc";
  content: {
    type: "bulletList";
    content: {
      type: "listItem";
      content: {
        type: "paragraph";
        content: { type: "text"; text: string }[];
      }[];
    }[];
  }[];
}

/** The tasks of a template step as the text of the step. */
export function tasksToStepDescription(
  tasks: readonly string[]
): StepDescription {
  return {
    type: "doc",
    content: [
      {
        type: "bulletList",
        content: tasks.map((task) => ({
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: task }] },
          ],
        })),
      },
    ],
  };
}

export interface PlannedStep {
  title: string;
  order: number;
  description?: StepDescription;
}

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * The steps to create when the `chosen` steps of a Vorlage are added to an
 * Anfrage with these steps: each chosen step whose title the Anfrage does
 * not have yet. A new step goes right before the next step of the Vorlage
 * that the Anfrage has (its `order` lies between the two neighbours), else
 * after the last step. Steps already there keep their order; nothing is
 * renumbered.
 */
export function planTemplateSteps(
  template: readonly Pick<TemplateStep, "key" | "title" | "tasks">[],
  chosen: readonly string[],
  existing: readonly { title?: unknown; order?: unknown }[]
): PlannedStep[] {
  const sequence = existing
    .map((step, index) => ({
      key: normalizeLabel(step.title),
      order: finiteOr(step.order, index + 1),
    }))
    .sort((a, b) => a.order - b.order);
  const taken = new Set(sequence.map((entry) => entry.key).filter(Boolean));
  const wanted = new Set(chosen);
  const keys = template.map((step) => normalizeLabel(step.title));
  const planned: PlannedStep[] = [];

  template.forEach((step, index) => {
    const key = keys[index];
    if (!wanted.has(step.key) || !key || taken.has(key)) return;

    const nextKey = keys
      .slice(index + 1)
      .find((candidate) => candidate && taken.has(candidate));
    const at = nextKey
      ? sequence.findIndex((entry) => entry.key === nextKey)
      : -1;
    let order: number;
    if (at === -1) {
      order = (sequence.length ? sequence[sequence.length - 1].order : 0) + 1;
      sequence.push({ key, order });
    } else {
      const after = sequence[at].order;
      const before = at > 0 ? sequence[at - 1].order : after - 1;
      order = (before + after) / 2;
      sequence.splice(at, 0, { key, order });
    }
    taken.add(key);

    planned.push({
      title: step.title.trim(),
      order,
      ...(step.tasks.length
        ? { description: tasksToStepDescription(step.tasks) }
        : {}),
    });
  });
  return planned;
}

/** Titles of the steps of the Vorlage in the order of the work. */
const TEMPLATE_STEP_POSITIONS = new Map(
  STEP_KEYS.map((key, index) => [normalizeLabel(STEP_TITLES[key]), index])
);

/** Where a step comes in the work, or null if the Vorlage has no such title. */
export function templateStepPosition(title: unknown): number | null {
  return TEMPLATE_STEP_POSITIONS.get(normalizeLabel(title)) ?? null;
}

/**
 * The steps of a request ({ stepKeys: [...] }), each once and in the order
 * of the work, or a German error for the dashboard.
 */
export function parseTemplateStepsInput(
  body: unknown
): { stepKeys: StepKey[] } | { error: string } {
  const keys =
    body && typeof body === "object"
      ? (body as { stepKeys?: unknown }).stepKeys
      : undefined;
  if (!Array.isArray(keys) || !keys.length) {
    return { error: "Bitte mindestens einen Schritt wählen." };
  }
  const known: readonly string[] = STEP_KEYS;
  if (!keys.every((key) => typeof key === "string" && known.includes(key))) {
    return { error: "Diesen Schritt gibt es in der Vorlage nicht." };
  }
  return { stepKeys: STEP_KEYS.filter((key) => keys.includes(key)) };
}
