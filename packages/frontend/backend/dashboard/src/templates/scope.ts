/**
 * What an Anfrage asks for: up to which point SYNERGIE installs
 * ("Schnittstelle"), which components it supplies ("Komponenten") and what
 * is special. The steps of a Vorlage depend on it (stepTemplates.ts).
 */
import type { AdviserProduct } from "../adviser/topics";
import type { ProjectValues } from "../builder/valueConditions";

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
  /** Own fields and answers by key, for conditions that ask about them. */
  values?: ProjectValues;
}

export const EMPTY_SCOPE: SubmitScope = {
  handover: null,
  components: [],
  extraWork: false,
  specialGround: false,
};

const levelOf = (handover: HandoverKey | null): number =>
  handover ? HANDOVER_LEVELS.indexOf(handover) : -1;

/** "A", "A und B", "A, B und C". */
export function joinGerman(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} und ${items[items.length - 1]}`;
}

/** What SYNERGIE does in an Anfrage, as the steps need it. */
export function workOf(scope: SubmitScope) {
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
