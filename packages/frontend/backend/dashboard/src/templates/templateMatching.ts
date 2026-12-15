/**
 * Step templates compared with an Anfrage — pure helpers, no database.
 *
 * An Anfrage asks for services: the options picked in its answers, such as
 * "Speicher" (see TEMPLATE_SERVICES). A template fits an Anfrage that asks
 * for every service of the template; of those, the one that covers the most
 * services is recommended. A step of a template counts as there if the
 * Anfrage has a step with the same title (case and accents do not matter).
 *
 * Applying a template creates only the missing steps, each right before the
 * next step of the template the Anfrage already has, else at the end. So
 * "ergänzen" keeps the order of the template.
 */
import {
  AUTO_APPLY_STEP_TEMPLATES,
  STEP_TEMPLATES,
  StepTemplate,
  TEMPLATE_SERVICES,
  TemplateService,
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

/**
 * Every option picked in the answers of an Anfrage (cards, checkboxes,
 * selects) as stored, without the contact form ("submit-form-…", e.g. "Wie
 * haben Sie von uns erfahren?"), and the services of an Anfrage entered by
 * hand (`submit.manual`).
 */
export function selectedOptionLabels(
  submit: { data?: unknown; manual?: unknown } | null | undefined
): string[] {
  const labels: string[] = [];
  for (const [, question] of entriesOf(submit?.data)) {
    const forms = (question as { form?: unknown } | null)?.form;
    for (const [, form] of entriesOf(forms)) {
      const entry = form as {
        uid?: unknown;
        selected?: { selectedOptions?: unknown };
      } | null;
      if (!entry || typeof entry !== "object") continue;
      if (typeof entry.uid === "string" && entry.uid.startsWith("submit-form-"))
        continue;
      const options = entry.selected?.selectedOptions;
      if (!Array.isArray(options)) continue;
      for (const option of options) {
        if (typeof option === "string" && option.trim()) {
          labels.push(option.trim());
        }
      }
    }
  }
  labels.push(...manualServices(submit));
  return labels;
}

/** Keys of the services (TEMPLATE_SERVICES) an Anfrage asks for. */
export function templateServiceKeysOf(
  submit: { data?: unknown; manual?: unknown } | null | undefined,
  services: Record<string, TemplateService> = TEMPLATE_SERVICES
): string[] {
  const picked = new Set(selectedOptionLabels(submit).map(normalizeLabel));
  return Object.keys(services).filter((key) =>
    services[key].aliases.some((alias) => picked.has(normalizeLabel(alias)))
  );
}

export interface TemplateComparison {
  template: StepTemplate;
  /** Services of the template the Anfrage asks for. */
  matched: string[];
  /** Services of the template the Anfrage does not ask for. */
  missing: string[];
  /** Services the Anfrage asks for that the template does not cover. */
  notCovered: string[];
  /** The Anfrage asks for every service of the template. */
  fits: boolean;
  /** The template that fits best; at most one, only if a service matched. */
  recommended: boolean;
  /** The steps of the template; `exists` if the Anfrage has it already. */
  steps: { title: string; exists: boolean }[];
  /** How many steps of the template the Anfrage does not have yet. */
  missingSteps: number;
}

/**
 * Every template compared with an Anfrage, best first: templates that fit
 * and match a service (the more services, the better), then those that fit
 * every Anfrage, then the rest (the default template first, the more
 * matching services the earlier). Otherwise in the order of the list.
 */
export function compareStepTemplates(input: {
  serviceKeys: readonly string[];
  stepTitles: readonly unknown[];
  templates?: readonly StepTemplate[];
}): TemplateComparison[] {
  const templates = input.templates ?? STEP_TEMPLATES;
  const asked = new Set(input.serviceKeys);
  const existing = new Set(
    input.stepTitles.map(normalizeLabel).filter(Boolean)
  );

  const rows = templates.map((template) => {
    const matched = template.services.filter((key) => asked.has(key));
    const missing = template.services.filter((key) => !asked.has(key));
    const steps = template.steps.map((step) => ({
      title: step.title,
      exists: existing.has(normalizeLabel(step.title)),
    }));
    return {
      template,
      matched,
      missing,
      notCovered: input.serviceKeys.filter(
        (key) => !template.services.includes(key)
      ),
      fits: missing.length === 0,
      recommended: false,
      steps,
      missingSteps: steps.filter((step) => !step.exists).length,
    };
  });

  // Array.prototype.sort is stable: ties keep the order of the list.
  const rank = (row: TemplateComparison) =>
    row.fits && row.matched.length ? 0 : row.fits ? 1 : 2;
  rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.matched.length - a.matched.length ||
      Number(!!b.template.isDefault) - Number(!!a.template.isDefault)
  );

  const best = rows.find((row) => row.fits && row.matched.length > 0);
  if (best) best.recommended = true;
  return rows;
}

/**
 * The templates whose steps a new Anfrage gets, while
 * AUTO_APPLY_STEP_TEMPLATES is on: the recommended one and, for services it
 * does not cover, the next that fit. An Anfrage that names no service of any
 * template gets the default one if it came from the funnel, and none if it
 * was entered by hand: there the office chooses.
 */
export function templatesForNewSubmit(
  submit: { data?: unknown; manual?: unknown },
  templates: readonly StepTemplate[] = STEP_TEMPLATES
): StepTemplate[] {
  if (!AUTO_APPLY_STEP_TEMPLATES) return [];
  const serviceKeys = templateServiceKeysOf(submit);
  const open = new Set(serviceKeys);
  const picked: StepTemplate[] = [];
  for (const row of compareStepTemplates({
    serviceKeys,
    stepTitles: [],
    templates,
  })) {
    if (!row.fits || !row.matched.some((key) => open.has(key))) continue;
    picked.push(row.template);
    row.matched.forEach((key) => open.delete(key));
  }
  if (picked.length || manualEntryOf(submit)) return picked;
  return templates.filter((template) => template.isDefault);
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
 * The steps to create when these templates are applied to an Anfrage with
 * these steps: every step of the templates whose title the Anfrage does not
 * have yet, each once. A new step goes right before the next step of its
 * template that the Anfrage has (its `order` lies between the two
 * neighbours), else after the last step. Steps already there keep their
 * order; nothing is renumbered.
 */
export function planTemplateSteps(
  templates: readonly StepTemplate[],
  existing: readonly { title?: unknown; order?: unknown }[]
): PlannedStep[] {
  const sequence = existing
    .map((step, index) => ({
      key: normalizeLabel(step.title),
      order: finiteOr(step.order, index + 1),
    }))
    .sort((a, b) => a.order - b.order);
  const taken = new Set(sequence.map((entry) => entry.key).filter(Boolean));
  const planned: PlannedStep[] = [];

  for (const template of templates) {
    const keys = template.steps.map((step) => normalizeLabel(step.title));
    template.steps.forEach((step, index) => {
      const key = keys[index];
      if (!key || taken.has(key)) return;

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
        ...(step.tasks?.length
          ? { description: tasksToStepDescription(step.tasks) }
          : {}),
      });
    });
  }
  return planned;
}

/** Titles of the steps of all templates in the order of the work. */
const TEMPLATE_STEP_POSITIONS = new Map(
  planTemplateSteps(STEP_TEMPLATES, [])
    .sort((a, b) => a.order - b.order)
    .map((step, index) => [normalizeLabel(step.title), index])
);

/** Where a step comes in the work, or null if no template has its title. */
export function templateStepPosition(title: unknown): number | null {
  return TEMPLATE_STEP_POSITIONS.get(normalizeLabel(title)) ?? null;
}

/**
 * The templates of a request ({ templateIds: [...] }), each once and in the
 * order sent, or a German error for the dashboard.
 */
export function parseApplyTemplatesInput(
  body: unknown,
  templates: readonly StepTemplate[] = STEP_TEMPLATES
): { templates: StepTemplate[] } | { error: string } {
  const ids =
    body && typeof body === "object"
      ? (body as { templateIds?: unknown }).templateIds
      : undefined;
  if (!Array.isArray(ids) || !ids.length) {
    return { error: "Bitte eine Vorlage wählen." };
  }
  const chosen: StepTemplate[] = [];
  for (const id of ids) {
    const template =
      typeof id === "string"
        ? templates.find((candidate) => candidate.id === id)
        : undefined;
    if (!template) return { error: "Diese Vorlage gibt es nicht." };
    if (!chosen.includes(template)) chosen.push(template);
  }
  return { templates: chosen };
}
