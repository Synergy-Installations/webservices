/**
 * How a Vorlage is written down: steps with tasks, each with a condition
 * where it is not always needed. The same form in the code (stepTemplates.ts,
 * classicTemplate.ts) and in the database, where the office changes it on
 * /dashboard/vorlagen.
 */
import { joinGerman, SubmitScope, workOf } from "./scope";

/** When a step or a task is needed. No condition: always. */
export const TEMPLATE_CONDITIONS = {
  complete: {
    label: "bei AC-Installation",
    hint: "Vorgeschlagen bei Schnittstelle AC-Installation.",
  },
  inspection: {
    label: "bei AC-Installation, Zusatzarbeiten oder besonderem Untergrund",
    hint: "Vorgeschlagen bei AC-Installation, Zusatzarbeiten oder besonderem Untergrund.",
  },
  extraWork: {
    label: "bei Zusatzarbeiten",
    hint: "Vorgeschlagen bei Zusatzarbeiten.",
  },
  specialGround: {
    label: "bei besonderem Untergrund",
    hint: "Vorgeschlagen bei besonderem Untergrund.",
  },
  panels: {
    label: "wenn Paneele montiert werden",
    hint: "Vorgeschlagen, wenn Paneele montiert werden.",
  },
  panelsWithCables: {
    label: "wenn Paneele und Kabelweg montiert werden",
    hint: "Vorgeschlagen, wenn Paneele und Kabelweg montiert werden.",
  },
  panelsWithoutCables: {
    label: "wenn nur Paneele montiert werden, ohne Kabelweg",
    hint: "Vorgeschlagen, wenn nur Paneele montiert werden.",
  },
  cables: {
    label: "wenn der Kabelweg montiert wird",
    hint: "Vorgeschlagen, wenn der Kabelweg montiert wird.",
  },
  panelsOrCables: {
    label: "wenn Paneele oder Kabelweg montiert werden",
    hint: "Vorgeschlagen, wenn Paneele oder Kabelweg montiert werden.",
  },
  surgeProtection: {
    label: "wenn der Überspannungsschutz montiert wird",
    hint: "Vorgeschlagen, wenn der Überspannungsschutz montiert wird.",
  },
  supplies: {
    label: "wenn wir Material liefern",
    hint: "Vorgeschlagen, wenn wir Material liefern (Komponenten).",
  },
  noSupplies: {
    label: "wenn kein Material angegeben ist",
    hint: "Vorgeschlagen, wenn kein Material angegeben ist.",
  },
  unknown: {
    label: "wenn die Anfrage nicht sagt, was montiert wird",
    hint: "Vorgeschlagen, wenn die Anfrage nicht sagt, was montiert wird.",
  },
} as const satisfies Record<string, { label: string; hint: string }>;
export type TemplateCondition = keyof typeof TEMPLATE_CONDITIONS;

export const isTemplateCondition = (
  value: unknown
): value is TemplateCondition =>
  typeof value === "string" && Object.keys(TEMPLATE_CONDITIONS).includes(value);

/**
 * Words in a task that are filled in for each Anfrage. A task whose word has
 * nothing to stand for is left out.
 */
export const TEMPLATE_WORDS = {
  material: "{Material}",
  devices: "{Geräte}",
  eachDevice: "{jedes Gerät}",
} as const;

export interface TemplateTaskDefinition {
  title: string;
  when?: TemplateCondition | null;
  /** The task is only complete with a photo. */
  needsPhoto?: boolean;
}

export interface TemplateStepDefinition {
  /** Stays the same when the step is renamed. */
  key: string;
  title: string;
  when?: TemplateCondition | null;
  tasks: readonly TemplateTaskDefinition[];
  /** Part of the work (STEP_PHASES), null if it fits none. */
  phase: number | null;
  /** What customers read about the step; empty: the general sentence. */
  meaning: string;
  /** „Muss ich etwas tun?“; empty: the general sentence. */
  customer: string;
  /** „Kunden informieren“ is ticked when the Anfrage moves to this step. */
  informCustomer: boolean;
}

export interface TemplateDefinition {
  key: string;
  name: string;
  /** What it is for, one sentence. */
  description: string;
  /** Proposed for a new Anfrage. Exactly one Vorlage. */
  isStandard: boolean;
  steps: readonly TemplateStepDefinition[];
}

/** One step of a Vorlage, worked out for an Anfrage. */
export interface TemplateStep {
  key: string;
  /** Becomes the step title (at most 300 characters). */
  title: string;
  /** What to do in this step. */
  tasks: string[];
  /** Those of `tasks` that need a photo. */
  photoTasks: string[];
  /** Proposed for this Anfrage, i.e. ticked at first. */
  proposed: boolean;
  /** For a step not proposed: when it would be. */
  hint?: string;
}

function conditionsOf(scope: SubmitScope): Record<TemplateCondition, boolean> {
  const work = workOf(scope);
  const known = !!scope.handover || scope.components.length > 0;
  return {
    complete: work.complete,
    inspection: work.complete || scope.extraWork || scope.specialGround,
    extraWork: scope.extraWork,
    specialGround: scope.specialGround,
    panels: work.panels,
    panelsWithCables: work.panels && work.cables,
    panelsWithoutCables: work.panels && !work.cables,
    cables: work.cables,
    panelsOrCables: work.panels || work.cables,
    surgeProtection: work.surgeProtection,
    supplies: work.supplies.length > 0,
    noSupplies: work.supplies.length === 0,
    unknown: !known,
  };
}

const fill = (text: string, word: string, value: string): string =>
  text.split(word).join(value);

/** The titles a task stands for in this Anfrage: none, one or several. */
function taskTitles(title: string, scope: SubmitScope): string[] {
  const { supplies, devices } = workOf(scope);
  const { material, devices: all, eachDevice } = TEMPLATE_WORDS;
  if (title.includes(material) && !supplies.length) return [];
  if (title.includes(all) && !devices.length) return [];
  const filled = fill(
    fill(title, material, joinGerman(supplies)),
    all,
    joinGerman(devices)
  );
  return filled.includes(eachDevice)
    ? devices.map((device) => fill(filled, eachDevice, device))
    : [filled];
}

/**
 * All steps of a Vorlage for an Anfrage with this scope, in the order of the
 * work: `proposed` are those it needs, the others can be ticked in addition.
 */
export function buildSteps(
  template: Pick<TemplateDefinition, "steps">,
  scope: SubmitScope
): TemplateStep[] {
  const holds = conditionsOf(scope);
  return template.steps.map((step) => {
    const tasks: string[] = [];
    const photoTasks: string[] = [];
    for (const task of step.tasks) {
      if (task.when && !holds[task.when]) continue;
      for (const title of taskTitles(task.title, scope)) {
        if (tasks.includes(title)) continue;
        tasks.push(title);
        if (task.needsPhoto) photoTasks.push(title);
      }
    }
    const proposed = !step.when || holds[step.when];
    return {
      key: step.key,
      title: step.title,
      tasks,
      photoTasks,
      proposed,
      ...(proposed || !step.when
        ? {}
        : { hint: TEMPLATE_CONDITIONS[step.when].hint }),
    };
  });
}
