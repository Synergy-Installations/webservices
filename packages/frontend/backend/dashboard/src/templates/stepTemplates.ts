/**
 * Vorlagen (step templates): ready-made lists of steps, one per kind of
 * order. In the steps of an Anfrage the office compares the templates with
 * the Anfrage (see templateMatching.ts) and creates the steps of one with a
 * click, or adds the steps still missing.
 *
 * Change the templates here; there is no admin page for them. Keep each
 * `id` once it is in use: the dashboard sends it to the server.
 *
 * Draft: the steps below are placeholders until the office has named its
 * real steps for each kind of order.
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
  /** Optional short text, becomes the step description. */
  description?: string;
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
   * (only for new Anfragen, see AUTO_APPLY_STEP_TEMPLATE). At most one.
   */
  isDefault?: boolean;
  /** The steps in their order. */
  steps: readonly StepTemplateStep[];
}

const step = (title: string): StepTemplateStep => ({ title });

export const STEP_TEMPLATES: readonly StepTemplate[] = [
  {
    id: "pv",
    title: "PV-Anlage",
    description: "Montage einer PV-Anlage ohne Speicher.",
    services: ["pv"],
    isDefault: true,
    steps: [
      step("Anfrage prüfen"),
      step("Besichtigung"),
      step("Angebot"),
      step("Auftragsbestätigung"),
      step("Material bestellen"),
      step("Montagetermin"),
      step("Montage"),
      step("Abnahme"),
      step("Rechnung"),
      step("Abgeschlossen"),
    ],
  },
  {
    id: "pv-speicher",
    title: "PV-Anlage mit Speicher",
    description: "Montage einer PV-Anlage mit Speicher.",
    services: ["pv", "speicher"],
    steps: [
      step("Anfrage prüfen"),
      step("Besichtigung"),
      step("Angebot"),
      step("Auftragsbestätigung"),
      step("Material und Speicher bestellen"),
      step("Montagetermin"),
      step("Montage"),
      step("Speicher anschließen"),
      step("Abnahme"),
      step("Rechnung"),
      step("Abgeschlossen"),
    ],
  },
  {
    id: "speicher",
    title: "Speicher nachrüsten",
    description: "Speicher für eine bestehende PV-Anlage.",
    services: ["speicher"],
    steps: [
      step("Anfrage prüfen"),
      step("Bestehende Anlage prüfen"),
      step("Angebot"),
      step("Auftragsbestätigung"),
      step("Speicher bestellen"),
      step("Montagetermin"),
      step("Speicher montieren"),
      step("Abnahme"),
      step("Rechnung"),
      step("Abgeschlossen"),
    ],
  },
  {
    id: "wallbox",
    title: "Wallbox",
    description: "Montage einer Wallbox.",
    services: ["wallbox"],
    steps: [
      step("Anfrage prüfen"),
      step("Angebot"),
      step("Auftragsbestätigung"),
      step("Montagetermin"),
      step("Wallbox montieren"),
      step("Abnahme"),
      step("Rechnung"),
      step("Abgeschlossen"),
    ],
  },
];

/**
 * New Anfragen from the funnel get the steps of the template that fits them
 * best (else the default template), and its first step becomes the current
 * one. Off until it is decided.
 */
export const AUTO_APPLY_STEP_TEMPLATE = false;

/** Status badge of a step from a template, the same as a step made by hand. */
export const TEMPLATE_STEP_STATUS = {
  message: "",
  code: "default_status",
  color: "CornflowerBlue",
} as const;
