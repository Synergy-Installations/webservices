/**
 * Vorlage (step template) of an Anfrage: the steps of an order, built from
 * what the Anfrage asks for instead of a fixed list per kind of order.
 *
 * The funnel asks up to which point SYNERGIE installs ("Schnittstelle":
 * only the panels, up to the surge protection, the inverter, the storage, or
 * everything with the AC installation) and which components SYNERGIE
 * supplies ("Komponenten"). From that, buildStepTemplate proposes the steps
 * and writes their tasks: a job "Unterkonstruktion bis ÜSS" gets no grid
 * application and no commissioning, a complete order gets the whole process
 * of Michael's process sheet. Steps not proposed are still offered: in the
 * dashboard the office ticks what it needs before the steps are created.
 *
 * Change the steps here; there is no admin page for them. Keep each `key`
 * once it is in use: the dashboard sends it to the server.
 *
 * Step titles and tasks are not internal: everyone in a project sees the
 * title of the current step, also the customer, and the tasks of every step
 * that is shared with them. So no prices and no names of companies here.
 * Each title has a text in stepTexts.ts (dashboard).
 */

import { ADVISER_TASKS } from "../adviser/steps";
import type { AdviserProduct } from "../adviser/topics";

/** Up to which point SYNERGIE installs, from little to everything. */
export const HANDOVER_LEVELS = [
  "paneele",
  "kabelweg",
  "uess",
  "wechselrichter",
  "speicher",
  "ac",
] as const;
export type HandoverKey = (typeof HANDOVER_LEVELS)[number];

/** Components SYNERGIE can supply, in the order of the work. */
export const COMPONENT_KEYS = [
  "unterkonstruktion",
  "paneele",
  "kabelweg",
  "uess",
  "wechselrichter",
  "smartmeter",
  "speicher",
  "notstrom",
  "energiemanager",
  "wallbox",
] as const;
export type ComponentKey = (typeof COMPONENT_KEYS)[number];

/** An answer of the funnel and what it is called in the dashboard. */
export interface ScopeOption {
  /** Shown in the dashboard. */
  label: string;
  /**
   * Option titles that mean it, as the funnel stores them (both languages,
   * also the funnel of 2025) and as the form for Anfragen entered by hand
   * offers them. Case and accents do not matter.
   */
  aliases: readonly string[];
}

/** Answers of "Schnittstelle?" (form uid interested-products-schnittstelle). */
export const HANDOVER_OPTIONS: Record<HandoverKey, ScopeOption> = {
  paneele: {
    label: "Paneele",
    aliases: [
      "Solarpaneele / Solarmodule",
      "Solar panels / Solar modules",
      "Dachmontage",
    ],
  },
  kabelweg: {
    label: "Kabelweg",
    aliases: ["Dachmontage + Kabelweg"],
  },
  uess: {
    label: "Überspannungsschutz",
    aliases: ["Überspannungsschutz (ÜSS)", "Surge protection (SPD)"],
  },
  wechselrichter: {
    label: "Wechselrichter",
    aliases: ["Wechselrichter", "Inverter"],
  },
  speicher: {
    label: "Speicher",
    aliases: [
      "Speicher",
      "Battery storage",
      "Dachmontage + Kabelweg + Wechselrichter + Speicher",
    ],
  },
  ac: {
    label: "AC-Installation",
    aliases: ["AC-Installation", "AC installation"],
  },
};

/** "Zusatzarbeiten", a further answer of "Schnittstelle?". */
export const EXTRA_WORK_ALIASES = ["Zusatzarbeiten", "Additional work"];

/** Answer of "Wähle den Untergrund?" that needs a look on site. */
export const SPECIAL_GROUND_ALIASES = ["Andere/Spezial", "Other/Special"];

/** Answers of "Welche Komponenten benötigen Sie?" and of the manual form. */
export const COMPONENT_OPTIONS: Record<ComponentKey, ScopeOption> = {
  unterkonstruktion: {
    label: "Unterkonstruktion",
    aliases: ["Unterkonstruktion", "Mounting structure"],
  },
  paneele: {
    label: "Paneele",
    aliases: ["Paneele", "Panels"],
  },
  kabelweg: {
    label: "Kabelweg und Potenzialausgleich",
    aliases: [
      "Kabelweg und Potenzialausgleich",
      "Cable routing and equipotential bonding",
    ],
  },
  uess: {
    label: "Überspannungsschutz",
    aliases: ["Überspannungsschutz", "Surge protection"],
  },
  wechselrichter: {
    label: "Wechselrichter",
    aliases: ["Wechselrichter", "Inverter"],
  },
  smartmeter: {
    label: "Smart Meter",
    aliases: ["Smart Meter"],
  },
  speicher: {
    label: "Speicher",
    aliases: ["Speicher", "Storage", "Battery storage"],
  },
  notstrom: {
    label: "Notstrom",
    aliases: ["Notstrom", "Backup power"],
  },
  energiemanager: {
    label: "Energiemanager",
    aliases: ["Energiemanager", "Energy manager"],
  },
  wallbox: {
    label: "Wallbox",
    aliases: ["Wallbox"],
  },
};

/** What an Anfrage asks for (see submitScopeOf). */
export interface SubmitScope {
  /** The farthest "Schnittstelle" picked; null if none. */
  handover: HandoverKey | null;
  /** Components SYNERGIE supplies, in the order of COMPONENT_KEYS. */
  components: ComponentKey[];
  /** "Zusatzarbeiten" picked. */
  extraWork: boolean;
  /** An unusual mounting ground ("Andere/Spezial"). */
  specialGround: boolean;
  /** Sent from the Berater on the website: its tasks (adviser/steps.ts). */
  advice?: AdviserProduct;
}

export const EMPTY_SCOPE: SubmitScope = {
  handover: null,
  components: [],
  extraWork: false,
  specialGround: false,
};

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

export interface TemplateStep {
  key: StepKey;
  /** Becomes the step title (at most 300 characters). */
  title: string;
  /** What to do in this step; becomes a list in the text of the step. */
  tasks: string[];
  /** Proposed for this Anfrage, i.e. ticked at first. */
  proposed: boolean;
  /** For a step not proposed: when it would be. */
  hint?: string;
}

const levelOf = (handover: HandoverKey | null): number =>
  handover ? HANDOVER_LEVELS.indexOf(handover) : -1;

/** "A", "A und B", "A, B und C". */
export function joinGerman(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} und ${items[items.length - 1]}`;
}

/** What SYNERGIE does in an Anfrage, as the steps need it. */
function workOf(scope: SubmitScope) {
  const level = levelOf(scope.handover);
  const has = (key: ComponentKey) => scope.components.includes(key);
  const reaches = (handover: HandoverKey) =>
    level >= HANDOVER_LEVELS.indexOf(handover);
  const complete = scope.handover === "ac";
  const panels = level >= 0 || has("paneele") || has("unterkonstruktion");
  const cables = reaches("kabelweg") || has("kabelweg");
  // The storage, unlike the inverter, is not part of every installation
  // that goes further: only if it is the "Schnittstelle" or supplied.
  const devices = [
    (reaches("wechselrichter") || has("wechselrichter")) && "Wechselrichter",
    (scope.handover === "speicher" || has("speicher")) && "Speicher",
    has("notstrom") && "Notstrom",
    has("energiemanager") && "Energiemanager",
    has("smartmeter") && "Smart Meter",
    has("wallbox") && "Wallbox",
  ].filter((device): device is string => !!device);
  return {
    complete,
    panels,
    cables,
    surgeProtection: reaches("uess") || has("uess"),
    devices,
    supplies: scope.components.map((key) => COMPONENT_OPTIONS[key].label),
  };
}

/**
 * The steps of an Anfrage with this scope, all of them in the order of the
 * work: `proposed` are those it needs, the others can be ticked in addition.
 */
export function buildStepTemplate(scope: SubmitScope): TemplateStep[] {
  if (scope.advice) {
    const tasks = ADVISER_TASKS[scope.advice];
    return buildStepTemplate(EMPTY_SCOPE).map(({ hint: _hint, ...step }) => ({
      ...step,
      tasks: tasks[step.key] ?? step.tasks,
      proposed: step.key in tasks,
    }));
  }
  const work = workOf(scope);
  const known = !!scope.handover || scope.components.length > 0;
  const step = (
    key: StepKey,
    tasks: (string | false)[],
    proposed = true,
    hint?: string
  ): TemplateStep => ({
    key,
    title: STEP_TITLES[key],
    tasks: tasks.filter((task): task is string => !!task),
    proposed,
    ...(proposed || !hint ? {} : { hint }),
  });

  return [
    step("anfrage", [
      "Daten vollständig aufnehmen",
      "Persönlich Kontakt aufnehmen",
      "Richtangebot senden, wenn sinnvoll",
      (work.complete || scope.extraWork || scope.specialGround) &&
        "Leitfaden und Termin für die Besichtigung senden",
    ]),
    step(
      "besichtigung",
      [
        work.complete &&
          "Beraten: örtliche Gegebenheiten, vorhandene Energietechnik, Wünsche",
        work.complete && "Komponenten zusammenstellen",
        "Montageort und Kabelwege prüfen",
        scope.specialGround && "Untergrund ansehen und Befestigung klären",
        scope.extraWork && "Zusatzarbeiten klären",
        "Unterlagen der Besichtigung ablegen",
      ],
      work.complete || scope.extraWork || scope.specialGround,
      "Vorgeschlagen bei AC-Installation, Zusatzarbeiten oder besonderem Untergrund."
    ),
    step("angebot", [
      work.complete && "Angebote für AC und DC einholen",
      work.supplies.length > 0 &&
        `Preise für das Material einholen: ${joinGerman(work.supplies)}`,
      "Angebot erstellen",
      "Angebot senden und besprechen",
    ]),
    step("auftrag", [
      "Auftragsbestätigung senden",
      "Erforderliche Dokumente an alle Beteiligten übergeben",
      work.complete && "Passenden Einspeisevertrag suchen",
      work.complete && "Förderantrag erstellen",
      work.complete && "Behördengänge, wenn erforderlich",
      work.complete && "Netzantrag einreichen",
    ]),
    step(
      "planung",
      [
        "Materialliste, Arbeitsanweisung und Checklisten erstellen",
        work.panels &&
          (work.cables
            ? "Belegungsplan und Stringplan erstellen"
            : "Belegungsplan erstellen"),
        work.panels &&
          "Statikplan für die Unterkonstruktion, wenn erforderlich",
        "Montage vorplanen, Montageteam und Kunden informieren",
      ],
      work.panels,
      "Vorgeschlagen, wenn Paneele montiert werden."
    ),
    step(
      "material",
      [
        work.complete &&
          "Material reservieren, bestellen erst mit Netzgenehmigung",
        work.supplies.length
          ? `${joinGerman(work.supplies)} bestellen`
          : "Material bestellen",
        (work.panels || work.cables) && "Kleinmaterial bestellen",
        "Material für den Auftrag vorbereiten",
      ],
      work.supplies.length > 0,
      "Vorgeschlagen, wenn wir Material liefern (Komponenten)."
    ),
    step("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Montageteam und Supervisor einteilen",
      "Arbeitsanweisung 1–2 Wochen vorher noch einmal senden",
      "Material aus dem Lager holen",
    ]),
    step("montage", [
      work.panels && "Dach vermessen und Kabelweg prüfen",
      work.devices.length > 0 && `Platz für ${joinGerman(work.devices)} prüfen`,
      work.panels && "Unterkonstruktion montieren, kontrollieren, Fotos senden",
      work.panels && "Paneele montieren",
      work.cables && "Kabelweg und Potenzialausgleich montieren, Fotos senden",
      work.cables && "Strings messen, Fotos senden",
      work.surgeProtection &&
        "Überspannungsschutz im Generatoranschlusskasten montieren, Fotos senden",
      ...work.devices.map((device) => `${device} montieren, Fotos senden`),
      work.complete && "Anlage AC-seitig anschließen",
      scope.extraWork && "Vereinbarte Zusatzarbeiten erledigen",
      !known && "Arbeiten laut Auftrag erledigen, Fotos senden",
      "Übergabe an den Kunden, Dokumentation ablegen",
    ]),
    step(
      "inbetriebnahme",
      [
        "AC-Installation prüfen, Prüfbefund ablegen",
        "Anlage in Betrieb nehmen",
        "Fertigmeldung an den Netzbetreiber senden",
        "Abschlussmappe übergeben: Datenblätter, Pläne, Prüfbefund, Fertigmeldung",
        "Einspeisevertrag abschließen",
      ],
      work.complete,
      "Vorgeschlagen bei Schnittstelle AC-Installation."
    ),
    step("rechnung", ["Rechnung erstellen und senden"]),
    step("abgeschlossen", []),
  ];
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
