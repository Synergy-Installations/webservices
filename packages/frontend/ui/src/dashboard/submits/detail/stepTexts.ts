/**
 * The steps of an Anfrage in plain words — pure, so it can be tested without
 * React. Known are the step titles of the templates (stepTemplates.ts); a
 * step with its own title gets the general texts.
 *
 * Everyone in a project reads these texts, also the customer: no internal
 * topics here.
 */
import { normalizeLabel } from "@com.synergy/frontend-backend-dashboard/templateMatching";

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
}

const NOTHING_TO_DO = "Sie müssen gerade nichts tun.";

const STEP_TEXTS: Record<string, StepText> = {
  Anfragebearbeitung: {
    phase: 0,
    meaning: "Wir prüfen die Anfrage und nehmen Kontakt auf.",
    customer: `${NOTHING_TO_DO} Wir melden uns bei Ihnen.`,
  },
  Besichtigung: {
    phase: 1,
    meaning: "Wir sehen uns den Montageort an und besprechen die Wünsche.",
    customer: "Wir vereinbaren mit Ihnen einen Termin.",
  },
  Angebot: {
    phase: 1,
    meaning: "Wir stellen das Angebot zusammen und besprechen es.",
    customer:
      "Sobald Sie das Angebot haben: Bitte prüfen Sie es und melden Sie sich bei Fragen.",
  },
  Auftragsannahme: {
    phase: 1,
    meaning:
      "Wir bestätigen den Auftrag und kümmern uns um Unterlagen und Anträge.",
    customer: "Bitte schicken Sie uns Unterlagen, wenn wir danach fragen.",
  },
  Planung: {
    phase: 2,
    meaning: "Wir planen die Anlage und die Montage im Detail.",
    customer: NOTHING_TO_DO,
  },
  Materialbeschaffung: {
    phase: 2,
    meaning: "Wir besorgen das Material.",
    customer: NOTHING_TO_DO,
  },
  Montagevorbereitung: {
    phase: 2,
    meaning: "Wir stimmen den Montagetermin ab und teilen das Team ein.",
    customer: "Wir stimmen den Termin mit Ihnen ab.",
  },
  Montage: {
    phase: 3,
    meaning: "Das Team montiert die Anlage vor Ort.",
    customer: "Bitte sorgen Sie dafür, dass das Team Zugang hat.",
  },
  Inbetriebnahme: {
    phase: 3,
    meaning: "Wir prüfen die Anlage und nehmen sie in Betrieb.",
    customer: NOTHING_TO_DO,
  },
  Rechnung: {
    phase: 4,
    meaning: "Wir stellen die Rechnung.",
    customer: "Wir schicken Ihnen die Rechnung.",
  },
  Abgeschlossen: {
    phase: 4,
    meaning: "Der Auftrag ist fertig.",
    customer: "Vielen Dank. Bei Fragen sind wir weiter für Sie da.",
  },
};

/** "Speicher montieren", "Wallbox montieren": one device. */
const DEVICE_MOUNTING: StepText = {
  phase: 3,
  meaning: "Das Team montiert vor Ort.",
  customer: STEP_TEXTS.Montage.customer,
};

const OWN_STEP: StepText = {
  phase: null,
  meaning: "",
  customer: "Wir melden uns, wenn wir etwas von Ihnen brauchen.",
};

const BY_LABEL = new Map(
  Object.entries(STEP_TEXTS).map(([title, text]) => [
    normalizeLabel(title),
    text,
  ])
);

export function stepText(title: unknown): StepText {
  const label = normalizeLabel(title);
  const known = BY_LABEL.get(label);
  if (known) return known;
  return /\S montieren$/.test(label) ? DEVICE_MOUNTING : OWN_STEP;
}
