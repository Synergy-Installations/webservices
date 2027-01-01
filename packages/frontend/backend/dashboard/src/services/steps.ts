/**
 * The steps of a project with several services: the Vorlagen of all of them
 * in one list, each step once, in the order of the work. Pure.
 */
import { conditionHolds, type ProjectValues } from "../builder/valueConditions";
import { normalizeLabel } from "../templates/normalizeLabel";
import { buildStepTemplate } from "../templates/stepTemplates";
import type {
  TemplateDefinition,
  TemplateStep,
} from "../templates/templateDefinition";
import type { SubmitScope } from "../templates/scope";
import type { Service, ServiceTemplate } from "./definition";
import { valuesForService } from "./ofProject";

export interface ServiceStep extends TemplateStep {
  /** Keys of the services it belongs to. */
  services: string[];
}

/**
 * The Vorlagen of a service for this project: all whose condition holds.
 * If none does, the first counts; one that is gone is left out, and without
 * any the standard one counts.
 */
export function templatesOfService<T extends TemplateDefinition>(
  service: Pick<Service, "key" | "templates">,
  templates: readonly T[],
  standard: T,
  values: ProjectValues
): T[] {
  const own = valuesForService(values, service.key);
  const there = service.templates.flatMap(
    ({ key, when }): { template: T; when: ServiceTemplate["when"] }[] => {
      const template = key
        ? templates.find((entry) => entry.key === key)
        : standard;
      return template ? [{ template, when }] : [];
    }
  );
  const fitting = there.filter(
    ({ when }) => !when || conditionHolds(when, own)
  );
  const chosen = fitting.length ? fitting : there.slice(0, 1);
  return chosen.length ? chosen.map(({ template }) => template) : [standard];
}

interface Part {
  service: string;
  template: TemplateDefinition;
  steps: TemplateStep[];
}

interface Entry {
  label: string;
  /** The part of the work; never goes back inside one Vorlage. */
  rank: number;
  versions: { service: string; step: TemplateStep }[];
  key: string;
}

/** What to do, without saying the same twice. */
function mergedTasks(steps: readonly TemplateStep[]) {
  const tasks = new Map<string, string>();
  const photos = new Set<string>();
  for (const step of steps) {
    for (const task of step.tasks) {
      const label = normalizeLabel(task);
      if (!tasks.has(label)) tasks.set(label, task);
      if (step.photoTasks.includes(task)) photos.add(label);
    }
  }
  const entries = Array.from(tasks.entries());
  return {
    tasks: entries.map(([, task]) => task),
    photoTasks: entries
      .filter(([label]) => photos.has(label))
      .map(([, task]) => task),
  };
}

const finished = ({ key, versions }: Entry): ServiceStep => {
  const proposed = versions.filter(({ step }) => step.proposed);
  const counts = proposed.length ? proposed : versions;
  const { title, hint } = versions[0].step;
  return {
    key,
    title,
    ...mergedTasks(counts.map(({ step }) => step)),
    proposed: proposed.length > 0,
    ...(proposed.length || !hint ? {} : { hint }),
    services: Array.from(new Set(counts.map(({ service }) => service))),
  };
};

/**
 * A step with a name that is there already is the same step: its tasks are
 * put together. Every other step goes right before the next one of its own
 * Vorlage that is there, else to the end of its part of the work.
 */
export function mergeParts(parts: readonly Part[]): ServiceStep[] {
  const merged: Entry[] = [];
  const isOnly = parts.length === 1;
  for (const { service, template, steps } of parts) {
    const labels = steps.map(({ title }) => normalizeLabel(title));
    let rank = 0;
    steps.forEach((step, index) => {
      rank = Math.max(rank, template.steps[index]?.phase ?? rank);
      const label = labels[index];
      const known = merged.find((entry) => entry.label === label);
      if (known) {
        known.versions.push({ service, step });
        return;
      }
      const next = labels
        .slice(index + 1)
        .map((candidate) =>
          merged.findIndex((entry) => entry.label === candidate)
        )
        .find((place) => place !== -1);
      let at = next ?? merged.length;
      if (next === undefined) {
        while (at > 0 && merged[at - 1].rank > rank) at--;
      }
      merged.splice(at, 0, {
        label,
        rank,
        versions: [{ service, step }],
        // Unique also with the same key in two Vorlagen.
        key: isOnly ? step.key : `${service}/${template.key}/${step.key}`,
      });
    });
  }
  return merged.map(finished);
}

/**
 * Every step these services can have in this project; `proposed` are those
 * it needs. With one service and one Vorlage exactly the steps of it.
 */
export function buildServiceSteps(input: {
  services: readonly Pick<Service, "key" | "templates">[];
  templates: readonly TemplateDefinition[];
  standard: TemplateDefinition;
  scope: SubmitScope;
  values: ProjectValues;
}): ServiceStep[] {
  const { services, templates, standard, scope, values } = input;
  return mergeParts(
    services.flatMap((service) =>
      templatesOfService(service, templates, standard, values).map(
        (template): Part => ({
          service: service.key,
          template,
          steps: buildStepTemplate(
            { ...scope, values: valuesForService(values, service.key) },
            template
          ),
        })
      )
    )
  );
}
