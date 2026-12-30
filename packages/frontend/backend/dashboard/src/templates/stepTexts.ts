/**
 * The steps of an Anfrage in plain words — for the pages and the mails, so
 * both say the same. Known are the steps of the Vorlagen, by their title; a
 * step with its own title gets the general texts. Pure.
 *
 * Everyone in a project reads these texts, also the customer: no internal
 * topics here.
 */
import { CLASSIC_TEMPLATE } from "./classicTemplate";
import { normalizeLabel } from "./normalizeLabel";
import { STANDARD_TEMPLATE } from "./stepTemplates";
import type { TemplateStepDefinition } from "./templateDefinition";

/**
 * The work in five parts. A customer sees only the steps shared with them,
 * so "Schritt 3 von 11" would be wrong for them; the parts are always right.
 */
export const STEP_PHASES = [
  "Anfrage",
  "Angebot",
  "Planung",
  "Montage",
  "Abschluss",
] as const;

export interface StepText {
  /** Index in STEP_PHASES, null for a step with its own title. */
  phase: number | null;
  /** What happens in this step; empty for a step with its own title. */
  meaning: string;
  /** What the customer has to do. */
  customer: string;
  /** „Kunden informieren“ is ticked when the Anfrage moves to this step. */
  informCustomer: boolean;
}

/** What a step of a Vorlage says, with the title it belongs to. */
export type StepTextEntry = StepText & { title: string };

const OWN_STEP: StepText = {
  phase: null,
  meaning: "",
  customer: "Wir melden uns, wenn wir etwas von Ihnen brauchen.",
  informCustomer: false,
};

/** "Speicher montieren", "Wallbox montieren": one device. */
const DEVICE_MOUNTING: StepText = {
  phase: 3,
  meaning: "Das Team montiert vor Ort.",
  customer: "Bitte sorgen Sie dafür, dass das Team Zugang hat.",
  informCustomer: false,
};

/** What customers read about a step; empty texts get the general sentence. */
export const textOfTemplateStep = (
  step: Pick<
    TemplateStepDefinition,
    "title" | "phase" | "meaning" | "customer" | "informCustomer"
  >
): StepTextEntry => ({
  title: step.title,
  phase: step.phase,
  meaning: step.meaning,
  customer: step.customer.trim() || OWN_STEP.customer,
  informCustomer: step.informCustomer,
});

/**
 * Looks texts up by title. If several Vorlagen have a step with the same
 * title, the first one counts.
 */
export function stepTextsFrom(
  entries: readonly StepTextEntry[]
): (title: unknown) => StepText {
  const byLabel = new Map<string, StepText>();
  for (const { title, ...text } of entries) {
    const label = normalizeLabel(title);
    if (label && !byLabel.has(label)) byLabel.set(label, text);
  }
  return (title) => {
    const label = normalizeLabel(title);
    const known = byLabel.get(label);
    if (known) return known;
    return /\S montieren$/.test(label) ? DEVICE_MOUNTING : OWN_STEP;
  };
}

/** The texts of the Vorlagen as they are written in the code. */
export const CODE_STEP_TEXTS: readonly StepTextEntry[] = [
  ...STANDARD_TEMPLATE.steps,
  ...CLASSIC_TEMPLATE.steps,
].map(textOfTemplateStep);

export const stepText = stepTextsFrom(CODE_STEP_TEXTS);
