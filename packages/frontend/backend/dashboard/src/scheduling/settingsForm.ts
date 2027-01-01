/**
 * The Regelwerk of the Montagekalender as the settings page edits it: names,
 * checks and what changed. Pure, for the server and the form. Changes only
 * count for new bookings; what is booked stays as it is.
 */
import { asWritten, type Translate } from "../language/translate";
import { formatDay, isDayKey, isObject, readNumber } from "../platform/inputs";
import type { MontageConfig } from "./config";
import {
  DurationSurcharges,
  formatDays,
  ROOF_TYPES,
  STANDARD_HOURS_PER_DAY,
} from "./duration";

export type MontageSettingsErrors = Partial<
  Record<keyof MontageConfig, string>
>;

/** Whole numbers with their limits. */
export const MONTAGE_NUMBERS = {
  leadBaseWeeks: { label: "Vorlauf", unit: "Wochen", min: 0, max: 52 },
  leadHeavyWeeks: {
    label: "Vorlauf mit Speicher oder Notstrom",
    unit: "Wochen",
    min: 0,
    max: 52,
  },
  bufferDays: {
    label: "Puffer je Auftrag",
    unit: "Arbeitstage",
    min: 0,
    max: 20,
  },
  horizonDays: { label: "Buchbar im Voraus", unit: "Tage", min: 14, max: 730 },
  holdTtlMinutes: {
    label: "Tage beim Buchen gesperrt",
    unit: "Minuten",
    min: 5,
    max: 120,
  },
} as const;

/** Hours of a working day; only the services of a company count in hours. */
export const HOURS_PER_DAY = {
  label: "Ein Arbeitstag hat",
  unit: "Stunden",
  min: 1,
  max: 24,
} as const;

export type MontageNumber = keyof typeof MONTAGE_NUMBERS;

/** From which value on a roof is steep and a building high. */
export const SURCHARGE_LIMITS = {
  steepFromDegrees: { label: "Steildach ab", unit: "Grad", min: 1, max: 90 },
  highFromMeters: {
    label: "Hohes Gebäude ab",
    unit: "Metern",
    min: 1,
    max: 200,
  },
} as const;
export type SurchargeLimit = keyof typeof SURCHARGE_LIMITS;

/** Days that difficult work adds, in the order of the form. */
export const SURCHARGE_LABELS = {
  steepRoof: "Steildach",
  highBuilding: "Hohes Gebäude",
  hardCabling: "Erschwerte Verlegung",
  storage: "Speicher",
  wallbox: "Wallbox",
  dismantling: "Demontage",
} as const;
export type Surcharge = keyof typeof SURCHARGE_LABELS;

const MAX_SURCHARGE = 20;

/** Longest job of one team and longest list of sizes and closures. */
const MAX_DAYS_PER_TEAM = 120;
const MAX_KWP = 100_000;
export const MAX_DURATION_RULES = 15;
export const MAX_CLOSED_DAYS = 400;

export const WEEKDAY_NAMES = [
  "Mo",
  "Di",
  "Mi",
  "Do",
  "Fr",
  "Sa",
  "So",
] as const;

function parseDurationRules(
  value: unknown
): { rules: MontageConfig["durationRules"] } | { error: string } {
  if (!Array.isArray(value) || !value.length) {
    return { error: "Bitte mindestens eine Dauer eintragen." };
  }
  if (value.length > MAX_DURATION_RULES) {
    return { error: `Bitte höchstens ${MAX_DURATION_RULES} Zeilen.` };
  }
  const rules: MontageConfig["durationRules"] = [];
  for (let index = 0; index < value.length; index++) {
    const row = isObject(value[index]) ? value[index] : {};
    const isLast = index === value.length - 1;
    const days = readNumber(row.daysPerTeam);
    if (
      days === null ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > MAX_DAYS_PER_TEAM
    ) {
      return {
        error: `Bitte überall ganze Arbeitstage von 1 bis ${MAX_DAYS_PER_TEAM} eintragen.`,
      };
    }
    if (isLast) {
      // The last row is for every size above the others.
      rules.push({ maxKwp: null, daysPerTeam: days });
      continue;
    }
    const kwp = readNumber(row.maxKwp);
    if (kwp === null || kwp <= 0 || kwp > MAX_KWP) {
      return { error: "Bitte bei jeder Zeile die Größe in kWp eintragen." };
    }
    const previous = rules[index - 1]?.maxKwp;
    if (typeof previous === "number" && kwp <= previous) {
      return { error: "Die Größen müssen von oben nach unten größer werden." };
    }
    rules.push({ maxKwp: kwp, daysPerTeam: days });
  }
  return { rules };
}

/** Half days, as typed; null if it is something else. */
function readHalfDays(value: unknown): number | null {
  const days = readNumber(value);
  return days !== null &&
    days >= 0 &&
    days <= MAX_SURCHARGE &&
    Number.isInteger(days * 2)
    ? days
    : null;
}

function parseSurcharges(
  value: unknown
): { surcharges: DurationSurcharges } | { error: string } {
  const input = isObject(value) ? value : {};
  const roofs = Array.isArray(input.roofTypes) ? input.roofTypes : [];
  const result = {
    roofTypes: ROOF_TYPES.map(({ type }) => ({
      type,
      days: readHalfDays(roofs.find((roof) => roof?.type === type)?.days ?? 0),
    })),
    ...Object.fromEntries(
      (Object.keys(SURCHARGE_LABELS) as Surcharge[]).map((name) => [
        name,
        readHalfDays(input[name]),
      ])
    ),
  };
  if (
    result.roofTypes.some(({ days }) => days === null) ||
    Object.values(result).includes(null as never)
  ) {
    return {
      error: `Bitte überall halbe oder ganze Tage bis ${MAX_SURCHARGE} eintragen, z. B. 0,5.`,
    };
  }
  const limits = {} as Record<SurchargeLimit, number>;
  for (const name of Object.keys(SURCHARGE_LIMITS) as SurchargeLimit[]) {
    const { label, unit, min, max } = SURCHARGE_LIMITS[name];
    const limit = readNumber(input[name]);
    if (limit === null || limit < min || limit > max) {
      return {
        error: `Bitte bei „${label}“ eine Zahl von ${min} bis ${max} ${unit} eintragen.`,
      };
    }
    limits[name] = limit;
  }
  return { surcharges: { ...result, ...limits } as DurationSurcharges };
}

/** The checked Regelwerk, or a German sentence for each field that is wrong. */
export function parseMontageSettings(
  body: unknown
): { value: MontageConfig } | { errors: MontageSettingsErrors } {
  const input = isObject(body) ? body : {};
  const errors: MontageSettingsErrors = {};

  const weekdays = Array.from(
    new Set(Array.isArray(input.workingWeekdays) ? input.workingWeekdays : [])
  ).filter(
    (day): day is number => Number.isInteger(day) && day >= 1 && day <= 7
  );
  if (!weekdays.length) {
    errors.workingWeekdays = "Bitte mindestens einen Arbeitstag auswählen.";
  }

  const durations = parseDurationRules(input.durationRules);
  if ("error" in durations) errors.durationRules = durations.error;

  const effort = parseSurcharges(input.surcharges);
  if ("error" in effort) errors.surcharges = effort.error;

  const numbers = {} as Record<MontageNumber, number>;
  for (const name of Object.keys(MONTAGE_NUMBERS) as MontageNumber[]) {
    const { min, max } = MONTAGE_NUMBERS[name];
    const number = readNumber(input[name]);
    if (
      number === null ||
      !Number.isInteger(number) ||
      number < min ||
      number > max
    ) {
      errors[name] = `Bitte eine ganze Zahl von ${min} bis ${max} eintragen.`;
    } else {
      numbers[name] = number;
    }
  }
  if (
    !errors.leadBaseWeeks &&
    !errors.leadHeavyWeeks &&
    numbers.leadHeavyWeeks < numbers.leadBaseWeeks
  ) {
    errors.leadHeavyWeeks =
      "Mit Speicher oder Notstrom darf der Vorlauf nicht kürzer sein als ohne.";
  }
  if (
    !errors.leadHeavyWeeks &&
    !errors.horizonDays &&
    numbers.horizonDays <= numbers.leadHeavyWeeks * 7
  ) {
    errors.horizonDays =
      "So bliebe nach dem Vorlauf kein Tag zum Buchen. Bitte mehr Tage eintragen.";
  }

  // Forms from before „Leistungen“ do not have it: then the standard counts.
  const hoursPerDay =
    input.hoursPerDay === undefined
      ? STANDARD_HOURS_PER_DAY
      : readNumber(input.hoursPerDay);
  if (
    hoursPerDay === null ||
    hoursPerDay < HOURS_PER_DAY.min ||
    hoursPerDay > HOURS_PER_DAY.max
  ) {
    errors.hoursPerDay = `Bitte eine Zahl von ${HOURS_PER_DAY.min} bis ${HOURS_PER_DAY.max} eintragen.`;
  }

  const closed = Array.isArray(input.additionalNonWorkingDays)
    ? input.additionalNonWorkingDays
    : [];
  if (!closed.every(isDayKey)) {
    errors.additionalNonWorkingDays = "Bitte nur richtige Tage eintragen.";
  } else if (new Set(closed).size > MAX_CLOSED_DAYS) {
    errors.additionalNonWorkingDays = `Bitte höchstens ${MAX_CLOSED_DAYS} Tage eintragen.`;
  }

  if (typeof input.twoTeamHalving !== "boolean") {
    errors.twoTeamHalving = "Bitte ein- oder ausschalten.";
  }

  if (
    Object.keys(errors).length ||
    "error" in durations ||
    "error" in effort ||
    hoursPerDay === null
  ) {
    return { errors };
  }
  return {
    value: {
      workingWeekdays: weekdays.sort((a, b) => a - b),
      durationRules: durations.rules,
      surcharges: effort.surcharges,
      twoTeamHalving: input.twoTeamHalving as boolean,
      hoursPerDay,
      ...numbers,
      additionalNonWorkingDays: Array.from(new Set(closed as string[])).sort(),
    },
  };
}

const nextDay = (day: string): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/**
 * Every day from the first to the last; empty if they are no days, stand the
 * wrong way round or are more than MAX_CLOSED_DAYS.
 */
export function daysBetween(from: string, to: string): string[] {
  if (!isDayKey(from) || !isDayKey(to) || to < from) return [];
  const days: string[] = [];
  for (let day = from; day <= to; day = nextDay(day)) {
    if (days.length >= MAX_CLOSED_DAYS) return [];
    days.push(day);
  }
  return days;
}

/** Days that follow each other as one period: a holiday, not 14 lines. */
export function groupDays(
  days: readonly string[]
): { from: string; to: string }[] {
  const periods: { from: string; to: string }[] = [];
  for (const day of Array.from(new Set(days)).filter(isDayKey).sort()) {
    const last = periods[periods.length - 1];
    if (last && nextDay(last.to) === day) last.to = day;
    else periods.push({ from: day, to: day });
  }
  return periods;
}

/** „24.12.2026“ or „24.12.2026 bis 06.01.2027“ */
export const formatPeriod = ({ from, to }: { from: string; to: string }) =>
  from === to ? formatDay(from) : `${formatDay(from)} bis ${formatDay(to)}`;

const formatKwp = (kwp: number) => String(kwp).replace(".", ",");

/** „unter 20 kWp: 2 Tage“, …, „ab 100 kWp: 10 Tage“ */
export function describeDurationRules(
  rules: MontageConfig["durationRules"]
): string[] {
  return rules.map((rule, index) => {
    const days = `${rule.daysPerTeam} ${rule.daysPerTeam === 1 ? "Tag" : "Tage"}`;
    if (rule.maxKwp !== null)
      return `unter ${formatKwp(rule.maxKwp)} kWp: ${days}`;
    const from = rules[index - 1]?.maxKwp;
    return typeof from === "number"
      ? `ab ${formatKwp(from)} kWp: ${days}`
      : `jede Größe: ${days}`;
  });
}

/** „Untergrund Falz: ½ Tag“, „Steildach ab 40 Grad: ½ Tag“, … without zeros */
export const describeSurcharges = (
  surcharges: DurationSurcharges,
  t: Translate = asWritten
): string[] =>
  [
    ...surcharges.roofTypes.map(({ type, days }) => ({
      label: `Untergrund ${ROOF_TYPES.find((roof) => roof.type === type)?.label ?? type}`,
      days,
    })),
    ...(Object.keys(SURCHARGE_LABELS) as Surcharge[]).map((name) => ({
      label:
        name === "steepRoof"
          ? `Steildach ab ${surcharges.steepFromDegrees} Grad`
          : name === "highBuilding"
            ? `Hohes Gebäude ab ${surcharges.highFromMeters} Metern`
            : SURCHARGE_LABELS[name],
      days: surcharges[name],
    })),
  ]
    .filter(({ days }) => days > 0)
    .map(({ label, days }) => `${t(label)}: ${t(formatDays(days))}`);

/** Before and after for the Änderungsprotokoll, ready to read. */
export function montageSettingsChanges(
  before: MontageConfig,
  after: MontageConfig,
  t: Translate = asWritten
): { key: string; before: unknown; after: unknown }[] {
  const inWords = (lines: string[]) => lines.map((line) => t(line));
  const weekdays = (config: MontageConfig) =>
    inWords(config.workingWeekdays.map((day) => WEEKDAY_NAMES[day - 1]));
  const closures = (config: MontageConfig) =>
    inWords(groupDays(config.additionalNonWorkingDays).map(formatPeriod));
  return [
    { key: "Arbeitstage", before: weekdays(before), after: weekdays(after) },
    {
      key: "Dauer der Montage",
      before: inWords(describeDurationRules(before.durationRules)),
      after: inWords(describeDurationRules(after.durationRules)),
    },
    {
      key: "Zuschläge nach Aufwand",
      before: describeSurcharges(before.surcharges, t),
      after: describeSurcharges(after.surcharges, t),
    },
    {
      key: "Zwei Teams brauchen halb so lang",
      before: before.twoTeamHalving,
      after: after.twoTeamHalving,
    },
    {
      key: `${t(HOURS_PER_DAY.label)} (${t(HOURS_PER_DAY.unit)})`,
      before: before.hoursPerDay,
      after: after.hoursPerDay,
    },
    ...(Object.keys(MONTAGE_NUMBERS) as MontageNumber[]).map((name) => ({
      key: `${t(MONTAGE_NUMBERS[name].label)} (${t(MONTAGE_NUMBERS[name].unit)})`,
      before: before[name],
      after: after[name],
    })),
    { key: "Betriebsurlaub", before: closures(before), after: closures(after) },
  ];
}
