/**
 * How long a Montage takes and why: the days for the size of the system, plus
 * what makes the work harder („Dauer nach Aufwand“). Pure, for the server,
 * the Montagekalender and the settings page.
 */
import type { MontageConfig } from "./config";
import { calendarDays, durationDaysPerTeam } from "./rules";

/** What the questionnaire says about the work on site. */
export interface WorkFacts {
  /** Option uids of „Untergrund“, e.g. "trapez". */
  roofTypes: string[];
  /** In degrees and metres; null without an answer. */
  tilt: number | null;
  height: number | null;
  hasStorage: boolean;
  hasWallbox: boolean;
}

/** Days for one team, in halves. 0: it makes no difference. */
export interface DurationSurcharges {
  roofTypes: { type: string; days: number }[];
  steepRoof: number;
  steepFromDegrees: number;
  highBuilding: number;
  highFromMeters: number;
  hardCabling: number;
  storage: number;
  wallbox: number;
  dismantling: number;
}

/** The roofs of the questionnaire; a test keeps them in step with it. */
export const ROOF_TYPES: readonly { type: string; label: string }[] = [
  { type: "trapez", label: "Trapez" },
  { type: "falz", label: "Falz" },
  { type: "flachdach", label: "Flachdach" },
  { type: "wärmepumpe", label: "Ziegel" },
  { type: "eternit", label: "Faserplatten" },
  { type: "bramac", label: "Prefa" },
  { type: "fassade", label: "Fassade" },
  { type: "carport", label: "Carport" },
  { type: "zaun", label: "Zaun" },
  { type: "freilache", label: "Freifläche" },
  { type: "winter-sommergarten", label: "Winter/Sommergarten" },
  { type: "klimasysteme-1", label: "Andere/Spezial" },
];

/** To begin with; the office sets them on the settings page. */
export const STANDARD_SURCHARGES: DurationSurcharges = {
  roofTypes: ROOF_TYPES.map(({ type }) => ({ type, days: 0 })),
  steepRoof: 0.5,
  steepFromDegrees: 40,
  highBuilding: 0.5,
  highFromMeters: 10,
  hardCabling: 0.5,
  storage: 0.5,
  wallbox: 0.5,
  dismantling: 1,
};

/** To begin with; only the services of a company count in hours. */
export const STANDARD_HOURS_PER_DAY = 8;

export const WORK_FACTORS = [
  "roof",
  "steepRoof",
  "highBuilding",
  "hardCabling",
  "storage",
  "wallbox",
  "dismantling",
] as const;
export type WorkFactor = (typeof WORK_FACTORS)[number];

export interface DurationPart {
  factor: WorkFactor;
  /** „Steildach“ */
  label: string;
  days: number;
}

/** A surcharge to choose; `isFound`: the answers of the Anfrage name it. */
export interface DurationOption extends DurationPart {
  isFound: boolean;
}

/** The time one service of the project takes („Leistungen“). */
export interface ServiceWork {
  key: string;
  name: string;
  /** „4 Stück“; "" while nobody has said it. */
  size: string;
  /** For the whole job; 0: nobody has entered how long it takes. */
  hours: number;
  /** Only the basis counts: „Heizlast“ is missing. */
  missing?: string;
}

/** Services that take their time by themselves, not by the size of a plant. */
export interface ServiceEffort {
  /** A plant is part of the job, so the rules for its size count as well. */
  hasPlant: boolean;
  work: ServiceWork[];
}

/** What a booking keeps of it. */
export interface WorkEffort {
  parts: DurationPart[];
  /** Working days in the calendar the office set itself. */
  fixedDays: number | null;
  /** Only with services beside Photovoltaik; without them as ever. */
  services?: ServiceEffort | null;
}

export const MAX_FIXED_DAYS = 120;

/** All surcharges that count something, and which of them apply. */
export function durationOptions(
  facts: WorkFacts,
  surcharges: DurationSurcharges
): DurationOption[] {
  // Several roofs: the one with the most work counts, not their sum.
  const roof = facts.roofTypes
    .filter(Boolean)
    .map((type) => ({
      label: ROOF_TYPES.find((entry) => entry.type === type)?.label ?? type,
      days:
        surcharges.roofTypes.find((entry) => entry.type === type)?.days ?? 0,
    }))
    .sort((a, b) => b.days - a.days)[0];
  const options: DurationOption[] = [
    ...(roof
      ? [
          {
            factor: "roof" as const,
            label: `Untergrund ${roof.label}`,
            days: roof.days,
            isFound: true,
          },
        ]
      : []),
    {
      factor: "steepRoof",
      label: "Steildach",
      days: surcharges.steepRoof,
      isFound: facts.tilt !== null && facts.tilt >= surcharges.steepFromDegrees,
    },
    {
      factor: "highBuilding",
      label: "Hohes Gebäude",
      days: surcharges.highBuilding,
      isFound:
        facts.height !== null && facts.height >= surcharges.highFromMeters,
    },
    // The questionnaire does not ask for these two: the office adds them.
    {
      factor: "hardCabling",
      label: "Erschwerte Verlegung",
      days: surcharges.hardCabling,
      isFound: false,
    },
    {
      factor: "storage",
      label: "Speicher",
      days: surcharges.storage,
      isFound: facts.hasStorage,
    },
    {
      factor: "wallbox",
      label: "Wallbox",
      days: surcharges.wallbox,
      isFound: facts.hasWallbox,
    },
    {
      factor: "dismantling",
      label: "Demontage",
      days: surcharges.dismantling,
      isFound: false,
    },
  ];
  return options.filter((option) => option.days > 0);
}

/** The chosen surcharges; without a choice those the Anfrage names. */
export const durationParts = (
  options: readonly DurationOption[],
  chosen?: readonly WorkFactor[] | null
): DurationPart[] =>
  options
    .filter(({ factor, isFound }) =>
      chosen ? chosen.includes(factor) : isFound
    )
    .map(({ factor, label, days }) => ({ factor, label, days }));

const sumOf = (parts: readonly DurationPart[]): number =>
  parts.reduce((sum, part) => sum + part.days, 0);

/** Days one team needs for the plant, what makes it harder and the services. */
function daysWithServices(
  kWp: number,
  cfg: MontageConfig,
  { parts, services }: WorkEffort
): number {
  const hours = (services?.work ?? []).reduce(
    (sum, { hours }) => sum + hours,
    0
  );
  return (
    (services?.hasPlant ? durationDaysPerTeam(kWp, cfg) : 0) +
    sumOf(parts) +
    hours / cfg.hoursPerDay
  );
}

const spanOf = (perTeam: number, teamCount: number, cfg: MontageConfig) =>
  cfg.twoTeamHalving ? perTeam / teamCount : perTeam;

/** 2.0000001 days are 2: hours do not always divide without a rest. */
const wholeDays = (days: number): number =>
  Math.max(1, Math.ceil(Math.round(days * 10_000) / 10_000));

/** Working days in the calendar for each team of the job. */
export const plannedDays = (
  kWp: number,
  teamCount: number,
  cfg: MontageConfig,
  effort?: WorkEffort | null
): number =>
  effort?.fixedDays ??
  (effort?.services
    ? wholeDays(spanOf(daysWithServices(kWp, cfg, effort), teamCount, cfg)) +
      cfg.bufferDays
    : calendarDays(kWp, teamCount, cfg, sumOf(effort?.parts ?? [])));

const decimal = (value: number): string => String(value).replace(".", ",");

/** 0.5 → „½ Tag“, 1.5 → „1½ Tage“ */
export function formatDays(days: number): string {
  const whole = Math.floor(days);
  const text = `${whole || (days % 1 ? "" : 0)}${days % 1 ? "½" : ""}`;
  return `${text} ${days <= 1 && days > 0 ? "Tag" : "Tage"}`;
}

/**
 * „Größe der Anlage: 2 Tage“, „Steildach: + ½ Tag“, …, one line each, so that
 * the lines lead to the planned days.
 */
export function describePlannedDays(
  kWp: number,
  teamCount: number,
  cfg: MontageConfig,
  effort?: WorkEffort | null
): string[] {
  if (effort?.fixedDays) return ["Vom Büro festgelegt"];
  if (effort?.services) {
    return describeWithServices(kWp, teamCount, cfg, effort, effort.services);
  }
  const base = durationDaysPerTeam(kWp, cfg);
  const parts = effort?.parts ?? [];
  const isHalved = cfg.twoTeamHalving && teamCount > 1;
  const perTeam = (base + sumOf(parts)) / (isHalved ? teamCount : 1);
  return [
    plantLine(kWp, base),
    ...parts.map((part) => `${part.label}: + ${formatDays(part.days)}`),
    ...(isHalved ? [`${teamCount} Teams teilen sich die Arbeit`] : []),
    ...(perTeam % 1 ? ["Aufgerundet auf ganze Tage"] : []),
    ...(cfg.bufferDays ? [`Puffer: + ${formatDays(cfg.bufferDays)}`] : []),
  ];
}

const plantLine = (kWp: number, days: number): string =>
  kWp > 0
    ? `${decimal(kWp)} kWp: ${formatDays(days)}`
    : `Leistung fehlt, gerechnet wie die kleinste Anlage: ${formatDays(days)}`;

const hoursWords = (hours: number): string =>
  hours === 1 ? "1 Stunde" : `${decimal(hours)} Stunden`;

/** „Klimaanlage (3 Stück): 16 Stunden“, one line for each service. */
function describeWithServices(
  kWp: number,
  teamCount: number,
  cfg: MontageConfig,
  effort: WorkEffort,
  { hasPlant, work }: ServiceEffort
): string[] {
  const isShared = cfg.twoTeamHalving && teamCount > 1;
  const days = spanOf(daysWithServices(kWp, cfg, effort), teamCount, cfg);
  return [
    ...(hasPlant ? [plantLine(kWp, durationDaysPerTeam(kWp, cfg))] : []),
    ...work.map(({ name, size, hours, missing }) => {
      const what = size ? `${name} (${size})` : name;
      if (!hours) return `${what}: noch keine Dauer eingetragen`;
      return missing
        ? `${what}: mindestens ${hoursWords(hours)}, ${missing} fehlt`
        : `${what}: ${hoursWords(hours)}`;
    }),
    ...effort.parts.map((part) => `${part.label}: + ${formatDays(part.days)}`),
    ...(work.some(({ hours }) => hours)
      ? [`Ein Arbeitstag hat ${hoursWords(cfg.hoursPerDay)}`]
      : []),
    ...(isShared ? [`${teamCount} Teams teilen sich die Arbeit`] : []),
    ...(wholeDays(days) > days + 0.0001 ? ["Aufgerundet auf ganze Tage"] : []),
    ...(cfg.bufferDays ? [`Puffer: + ${formatDays(cfg.bufferDays)}`] : []),
  ];
}

/** A choice from a request: unknown factors are left out; null if none came. */
export function parseWorkFactors(value: unknown): WorkFactor[] | null {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : null;
  return list && WORK_FACTORS.filter((factor) => list.includes(factor));
}

/** Days set by the office: whole, 1 to MAX_FIXED_DAYS; else null. */
export function parseFixedDays(value: unknown): number | null {
  const days = typeof value === "string" && value ? Number(value) : value;
  return typeof days === "number" &&
    Number.isInteger(days) &&
    days >= 1 &&
    days <= MAX_FIXED_DAYS
    ? days
    : null;
}
