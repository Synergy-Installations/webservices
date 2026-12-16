/**
 * Vorlagen (step templates): ready-made lists of steps, one per kind of
 * order. A new Anfrage gets the steps of the templates that fit it (see
 * AUTO_APPLY_STEP_TEMPLATES). In the steps of an Anfrage the office compares
 * the templates with it (see templateMatching.ts) and creates the steps of
 * one with a click, or adds the steps still missing.
 *
 * Change the templates here; there is no admin page for them. Keep each
 * `id` once it is in use: the dashboard sends it to the server.
 *
 * Step titles and tasks are not internal: everyone in a project sees the
 * title of the current step, also the customer, and the tasks of every step
 * that is shared with them. So no prices and no names of companies here.
 *
 * Use the same title for the same work in every template. Templates are
 * combined by title, and the overview groups the Anfragen by it.
 */

/** A service an Anfrage can ask for, recognised in its answers. */
export interface TemplateService {
  /** Shown in the dashboard. */
  label: string;
  /**
   * Option titles that mean this service, as the funnel stores them (both
   * languages) and as the form for Anfragen entered by hand offers them.
   * Case and accents do not matter.
   */
  aliases: readonly string[];
}

/** The services templates are compared by (see templateServiceKeysOf). */
export const TEMPLATE_SERVICES: Record<string, TemplateService> = {
  pv: {
    label: "PV-Module",
    aliases: [
      "Paneele",
      "Panels",
      "Solarpaneele / Solarmodule",
      "Solar panels / Solar modules",
    ],
  },
  speicher: {
    label: "Speicher",
    aliases: ["Speicher", "Storage", "Battery storage"],
  },
  wallbox: {
    label: "Wallbox",
    aliases: ["Wallbox"],
  },
};

export interface StepTemplateStep {
  /** Becomes the step title (at most 300 characters). */
  title: string;
  /** What to do in this step; becomes a list in the text of the step. */
  tasks?: readonly string[];
}

export interface StepTemplate {
  /** Stable id (lower case, digits, "-"). */
  id: string;
  /** Shown in the dashboard. */
  title: string;
  /** One short sentence: what kind of order this is for. */
  description: string;
  /**
   * Keys of TEMPLATE_SERVICES this template is for. It fits an Anfrage that
   * asks for all of them; without any it fits every Anfrage.
   */
  services: readonly string[];
  /**
   * Used when the answers of an Anfrage name no service of any template
   * (only for new Anfragen, see AUTO_APPLY_STEP_TEMPLATES). At most one.
   */
  isDefault?: boolean;
  /** The steps in their order. */
  steps: readonly StepTemplateStep[];
}

/** Steps that are the same for every kind of order. */
const INQUIRY: StepTemplateStep = {
  title: "Anfragebearbeitung",
  tasks: [
    "Daten vollständig aufnehmen",
    "Persönlich Kontakt aufnehmen",
    "Richtangebot senden, wenn sinnvoll",
    "Leitfaden und Termin für die Besichtigung senden",
  ],
};
const ASSEMBLY_PREPARATION: StepTemplateStep = {
  title: "Montagevorbereitung",
  tasks: [
    "Termin mit dem Kunden abstimmen",
    "Montageteam und Supervisor einteilen",
    "Arbeitsanweisung 1–2 Wochen vorher noch einmal senden",
    "Material aus dem Lager holen",
  ],
};
const INVOICE: StepTemplateStep = {
  title: "Rechnung",
  tasks: ["Rechnung erstellen und senden"],
};
const DONE: StepTemplateStep = { title: "Abgeschlossen" };

/** A complete PV order, from the Anfrage to the invoice. */
const pvSteps = ({ storage }: { storage: boolean }): StepTemplateStep[] => [
  INQUIRY,
  {
    title: "Besichtigung",
    tasks: [
      "Beraten: örtliche Gegebenheiten, vorhandene Energietechnik, Wünsche",
      "Komponenten zusammenstellen",
      "Montageort und Kabelwege prüfen",
      "Unterlagen der Besichtigung ablegen",
    ],
  },
  {
    title: "Angebot",
    tasks: [
      "Angebote für Material, AC und DC einholen",
      "Angebot erstellen",
      "Angebot senden und besprechen",
    ],
  },
  {
    title: "Auftragsannahme",
    tasks: [
      "Auftragsbestätigung senden",
      "Erforderliche Dokumente an alle Beteiligten übergeben",
      "Passenden Einspeisevertrag suchen",
      "Förderantrag erstellen",
      "Behördengänge, wenn erforderlich",
      "Netzantrag einreichen",
    ],
  },
  {
    title: "Planung",
    tasks: [
      "Materialliste, Arbeitsanweisung und Checklisten erstellen",
      "Belegungsplan und Stringplan erstellen",
      "Statikplan für die Unterkonstruktion, wenn erforderlich",
      "Montage vorplanen, Montageteam und Kunden informieren",
    ],
  },
  {
    title: "Materialbeschaffung",
    tasks: [
      "Material reservieren, bestellen erst mit Netzgenehmigung",
      storage
        ? "Module, Wechselrichter, Speicher und Überspannungsschutz bestellen"
        : "Module, Wechselrichter und Überspannungsschutz bestellen",
      "Unterkonstruktion und Kleinmaterial bestellen",
      "Weiteres Zubehör besorgen, wenn erforderlich",
      "Material für den Auftrag vorbereiten",
    ],
  },
  ASSEMBLY_PREPARATION,
  {
    title: "Montage",
    tasks: [
      storage
        ? "Dach vermessen, Kabelweg und Platz für Wechselrichter und Speicher prüfen"
        : "Dach vermessen, Kabelweg und Platz für den Wechselrichter prüfen",
      "Unterkonstruktion montieren, kontrollieren, Fotos senden",
      "Kabelweg montieren, Fotos senden",
      "Paneele montieren",
      "Strings messen, Fotos senden",
      storage
        ? "Wechselrichter, Speicher und Überspannungsschutz montieren, Fotos senden"
        : "Wechselrichter und Überspannungsschutz montieren, Fotos senden",
      "Anlage anschließen",
      "Anlage an den Kunden übergeben, Dokumentation ablegen",
    ],
  },
  {
    title: "Inbetriebnahme",
    tasks: [
      "AC-Installation prüfen, Prüfbefund ablegen",
      "Anlage in Betrieb nehmen",
      "Fertigmeldung an den Netzbetreiber senden",
      "Abschlussmappe übergeben: Datenblätter, Pläne, Prüfbefund, Fertigmeldung",
      "Einspeisevertrag abschließen",
    ],
  },
  INVOICE,
  DONE,
];

/**
 * One device without a new PV system: the complete order in short. Still a
 * draft. `device` stands at the start of a task ("Speicher montieren").
 */
const deviceSteps = (
  device: string,
  inspection: string
): StepTemplateStep[] => [
  INQUIRY,
  {
    title: "Besichtigung",
    tasks: [inspection, "Unterlagen der Besichtigung ablegen"],
  },
  {
    title: "Angebot",
    tasks: ["Angebot erstellen", "Angebot senden und besprechen"],
  },
  {
    title: "Auftragsannahme",
    tasks: [
      "Auftragsbestätigung senden",
      "Erforderliche Dokumente an alle Beteiligten übergeben",
      "Netzantrag und Förderantrag, wenn erforderlich",
    ],
  },
  {
    title: "Materialbeschaffung",
    tasks: [`${device} und Zubehör bestellen`],
  },
  ASSEMBLY_PREPARATION,
  {
    title: `${device} montieren`,
    tasks: [
      `${device} montieren und anschließen, Fotos senden`,
      "Übergabe an den Kunden, Dokumentation ablegen",
    ],
  },
  {
    title: "Inbetriebnahme",
    tasks: [
      "Installation prüfen, Prüfbefund ablegen",
      `${device} in Betrieb nehmen`,
      "Fertigmeldung an den Netzbetreiber, wenn erforderlich",
    ],
  },
  INVOICE,
  DONE,
];

export const STEP_TEMPLATES: readonly StepTemplate[] = [
  {
    id: "pv",
    title: "PV-Anlage",
    description: "Gesamtauftrag für eine PV-Anlage ohne Speicher.",
    services: ["pv"],
    isDefault: true,
    steps: pvSteps({ storage: false }),
  },
  {
    id: "pv-speicher",
    title: "PV-Anlage mit Speicher",
    description: "Gesamtauftrag für eine PV-Anlage mit Speicher.",
    services: ["pv", "speicher"],
    steps: pvSteps({ storage: true }),
  },
  {
    id: "speicher",
    title: "Speicher nachrüsten",
    description: "Speicher für eine bestehende PV-Anlage.",
    services: ["speicher"],
    steps: deviceSteps(
      "Speicher",
      "Bestehende Anlage, Platz für den Speicher und Kabelweg prüfen"
    ),
  },
  {
    id: "wallbox",
    title: "Wallbox",
    description: "Montage einer Wallbox.",
    services: ["wallbox"],
    steps: deviceSteps(
      "Wallbox",
      "Zählerkasten, Platz für die Wallbox und Kabelweg prüfen"
    ),
  },
];

/**
 * New Anfragen get the steps of the templates that fit them, and the first
 * step becomes the current one. They are a proposal: the office changes,
 * adds and deletes steps as it likes. `false` switches this off.
 */
export const AUTO_APPLY_STEP_TEMPLATES: boolean = true;

/** Status badge of a step from a template, the same as a step made by hand. */
export const TEMPLATE_STEP_STATUS = {
  message: "",
  code: "default_status",
  color: "CornflowerBlue",
} as const;
