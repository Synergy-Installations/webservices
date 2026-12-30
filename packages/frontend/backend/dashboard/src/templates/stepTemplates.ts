/**
 * The standard Vorlage (step template) of an Anfrage: the steps of an order,
 * built from what the Anfrage asks for instead of a fixed list per kind of
 * order.
 *
 * The funnel asks up to which point SYNERGIE installs ("Schnittstelle":
 * only the panels, up to the surge protection, the inverter, the storage, or
 * everything with the AC installation) and which components SYNERGIE
 * supplies ("Komponenten"), see scope.ts. From that, buildStepTemplate
 * proposes the steps and writes their tasks: a job "Unterkonstruktion bis
 * ÜSS" gets no grid application and no commissioning, a complete order gets
 * the whole process of Michael's process sheet. Steps not proposed are still
 * offered: in the dashboard the office ticks what it needs before the steps
 * are created.
 *
 * The office can change the Vorlagen on /dashboard/vorlagen; what stands
 * here holds until then and is what „Auf Standard zurücksetzen“ brings back.
 * Keep each `key` once it is in use: the dashboard sends it to the server.
 *
 * Step titles are not internal: everyone in a project sees the title of the
 * current step, also the customer. No prices and no names of companies here,
 * also not in the tasks.
 */
import { ADVISER_TASKS } from "../adviser/steps";
import { EMPTY_SCOPE, SubmitScope } from "./scope";
import {
  buildSteps,
  TemplateDefinition,
  TemplateStep,
  TemplateStepDefinition,
} from "./templateDefinition";

export * from "./scope";
export type { TemplateStep } from "./templateDefinition";

/** Keys of the steps, in their order. */
export const STEP_KEYS = [
  "anfrage",
  "besichtigung",
  "angebot",
  "auftrag",
  "planung",
  "material",
  "vorbereitung",
  "montage",
  "inbetriebnahme",
  "rechnung",
  "abgeschlossen",
] as const;
export type StepKey = (typeof STEP_KEYS)[number];

/** The titles; the same work has the same title in every Anfrage. */
export const STEP_TITLES: Record<StepKey, string> = {
  anfrage: "Anfragebearbeitung",
  besichtigung: "Besichtigung",
  angebot: "Angebot",
  auftrag: "Auftragsannahme",
  planung: "Planung",
  material: "Materialbeschaffung",
  vorbereitung: "Montagevorbereitung",
  montage: "Montage",
  inbetriebnahme: "Inbetriebnahme",
  rechnung: "Rechnung",
  abgeschlossen: "Abgeschlossen",
};

const NOTHING_TO_DO = "Sie müssen gerade nichts tun.";

type StepContent = Omit<TemplateStepDefinition, "key" | "title">;

const STEPS: Record<StepKey, StepContent> = {
  anfrage: {
    phase: 0,
    meaning: "Wir prüfen die Anfrage und nehmen Kontakt auf.",
    customer: `${NOTHING_TO_DO} Wir melden uns bei Ihnen.`,
    informCustomer: false,
    tasks: [
      { title: "Daten vollständig aufnehmen" },
      { title: "Persönlich Kontakt aufnehmen" },
      { title: "Richtangebot senden, wenn sinnvoll" },
      {
        title: "Leitfaden und Termin für die Besichtigung senden",
        when: "inspection",
      },
    ],
  },
  besichtigung: {
    when: "inspection",
    phase: 1,
    meaning: "Wir sehen uns den Montageort an und besprechen die Wünsche.",
    customer: "Wir vereinbaren mit Ihnen einen Termin.",
    informCustomer: false,
    tasks: [
      {
        title:
          "Beraten: örtliche Gegebenheiten, vorhandene Energietechnik, Wünsche",
        when: "complete",
      },
      { title: "Komponenten zusammenstellen", when: "complete" },
      { title: "Montageort und Kabelwege prüfen" },
      {
        title: "Untergrund ansehen und Befestigung klären",
        when: "specialGround",
      },
      { title: "Zusatzarbeiten klären", when: "extraWork" },
      { title: "Unterlagen der Besichtigung ablegen" },
    ],
  },
  angebot: {
    phase: 1,
    meaning: "Wir stellen das Angebot zusammen und besprechen es.",
    customer:
      "Sobald Sie das Angebot haben: Bitte prüfen Sie es und melden Sie sich bei Fragen.",
    informCustomer: true,
    tasks: [
      { title: "Angebote für AC und DC einholen", when: "complete" },
      { title: "Preise für das Material einholen: {Material}" },
      { title: "Angebot erstellen" },
      { title: "Angebot senden und besprechen" },
    ],
  },
  auftrag: {
    phase: 1,
    meaning:
      "Wir bestätigen den Auftrag und kümmern uns um Unterlagen und Anträge.",
    customer: "Bitte schicken Sie uns Unterlagen, wenn wir danach fragen.",
    informCustomer: true,
    tasks: [
      { title: "Auftragsbestätigung senden" },
      { title: "Erforderliche Dokumente an alle Beteiligten übergeben" },
      { title: "Passenden Einspeisevertrag suchen", when: "complete" },
      { title: "Förderantrag erstellen", when: "complete" },
      { title: "Behördengänge, wenn erforderlich", when: "complete" },
      { title: "Netzantrag einreichen", when: "complete" },
    ],
  },
  planung: {
    when: "panels",
    phase: 2,
    meaning: "Wir planen die Anlage und die Montage im Detail.",
    customer: NOTHING_TO_DO,
    informCustomer: false,
    tasks: [
      { title: "Materialliste, Arbeitsanweisung und Checklisten erstellen" },
      {
        title: "Belegungsplan und Stringplan erstellen",
        when: "panelsWithCables",
      },
      { title: "Belegungsplan erstellen", when: "panelsWithoutCables" },
      {
        title: "Statikplan für die Unterkonstruktion, wenn erforderlich",
        when: "panels",
      },
      { title: "Montage vorplanen, Montageteam und Kunden informieren" },
    ],
  },
  material: {
    when: "supplies",
    phase: 2,
    meaning: "Wir besorgen das Material.",
    customer: NOTHING_TO_DO,
    informCustomer: false,
    tasks: [
      {
        title: "Material reservieren, bestellen erst mit Netzgenehmigung",
        when: "complete",
      },
      { title: "{Material} bestellen" },
      { title: "Material bestellen", when: "noSupplies" },
      { title: "Kleinmaterial bestellen", when: "panelsOrCables" },
      { title: "Material für den Auftrag vorbereiten" },
    ],
  },
  vorbereitung: {
    phase: 2,
    meaning: "Wir stimmen den Montagetermin ab und teilen das Team ein.",
    customer: "Wir stimmen den Termin mit Ihnen ab.",
    informCustomer: false,
    tasks: [
      { title: "Termin mit dem Kunden abstimmen" },
      { title: "Montageteam und Supervisor einteilen" },
      { title: "Arbeitsanweisung 1–2 Wochen vorher noch einmal senden" },
      { title: "Material aus dem Lager holen" },
    ],
  },
  montage: {
    phase: 3,
    meaning: "Das Team montiert die Anlage vor Ort.",
    customer: "Bitte sorgen Sie dafür, dass das Team Zugang hat.",
    informCustomer: true,
    tasks: [
      { title: "Dach vermessen und Kabelweg prüfen", when: "panels" },
      { title: "Platz für {Geräte} prüfen" },
      {
        title: "Unterkonstruktion montieren, kontrollieren, Fotos senden",
        when: "panels",
        needsPhoto: true,
      },
      { title: "Paneele montieren", when: "panels" },
      {
        title: "Kabelweg und Potenzialausgleich montieren, Fotos senden",
        when: "cables",
        needsPhoto: true,
      },
      {
        title: "Strings messen, Fotos senden",
        when: "cables",
        needsPhoto: true,
      },
      {
        title:
          "Überspannungsschutz im Generatoranschlusskasten montieren, Fotos senden",
        when: "surgeProtection",
        needsPhoto: true,
      },
      { title: "{jedes Gerät} montieren, Fotos senden", needsPhoto: true },
      { title: "Anlage AC-seitig anschließen", when: "complete" },
      { title: "Vereinbarte Zusatzarbeiten erledigen", when: "extraWork" },
      {
        title: "Arbeiten laut Auftrag erledigen, Fotos senden",
        when: "unknown",
        needsPhoto: true,
      },
      { title: "Übergabe an den Kunden, Dokumentation ablegen" },
    ],
  },
  inbetriebnahme: {
    when: "complete",
    phase: 3,
    meaning: "Wir prüfen die Anlage und nehmen sie in Betrieb.",
    customer: NOTHING_TO_DO,
    informCustomer: false,
    tasks: [
      { title: "AC-Installation prüfen, Prüfbefund ablegen" },
      { title: "Anlage in Betrieb nehmen" },
      { title: "Fertigmeldung an den Netzbetreiber senden" },
      {
        title:
          "Abschlussmappe übergeben: Datenblätter, Pläne, Prüfbefund, Fertigmeldung",
      },
      { title: "Einspeisevertrag abschließen" },
    ],
  },
  rechnung: {
    phase: 4,
    meaning: "Wir stellen die Rechnung.",
    customer: "Wir schicken Ihnen die Rechnung.",
    informCustomer: false,
    tasks: [{ title: "Rechnung erstellen und senden" }],
  },
  abgeschlossen: {
    phase: 4,
    meaning: "Der Auftrag ist fertig.",
    customer: "Vielen Dank. Bei Fragen sind wir weiter für Sie da.",
    informCustomer: true,
    tasks: [],
  },
};

export const STANDARD_TEMPLATE: TemplateDefinition = {
  key: "standard",
  name: "Passend zur Anfrage",
  description:
    "Schritte und Aufgaben richten sich danach, was in der Anfrage steht.",
  isStandard: true,
  steps: STEP_KEYS.map((key) => ({
    key,
    title: STEP_TITLES[key],
    ...STEPS[key],
  })),
};

/**
 * The steps of an Anfrage with this scope, all of them in the order of the
 * work: `proposed` are those it needs, the others can be ticked in addition.
 *
 * An Anfrage from the Berater on the website has tasks of its own
 * (adviser/steps.ts), where the Vorlage has the steps they belong to.
 */
export function buildStepTemplate(
  scope: SubmitScope,
  template: Pick<TemplateDefinition, "steps"> = STANDARD_TEMPLATE
): TemplateStep[] {
  const advised = scope.advice && ADVISER_TASKS[scope.advice];
  const hasStep = (key: string) =>
    template.steps.some((step) => step.key === key);
  if (!advised || !Object.keys(advised).every(hasStep)) {
    return buildSteps(template, scope);
  }
  const tasksOf = new Map(Object.entries(advised));
  return buildSteps(template, EMPTY_SCOPE).map(({ hint: _hint, ...step }) => {
    const tasks = tasksOf.get(step.key);
    return tasks
      ? { ...step, tasks, photoTasks: [], proposed: true }
      : { ...step, proposed: false };
  });
}

/**
 * New Anfragen get the proposed steps, and the first step becomes the
 * current one. They are a proposal: the office changes, adds and deletes
 * steps as it likes. `false` switches this off.
 */
export const AUTO_APPLY_STEP_TEMPLATES: boolean = true;

/** Status badge of a step from the template, the same as one made by hand. */
export const TEMPLATE_STEP_STATUS = {
  message: "",
  code: "default_status",
  color: "CornflowerBlue",
} as const;
