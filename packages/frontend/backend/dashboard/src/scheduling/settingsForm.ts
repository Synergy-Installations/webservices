/**
 * The Regelwerk of the Montagekalender as the settings page edits it: names,
 * checks and what changed. Pure, for the server and the form. Changes only
 * count for new bookings; what is booked stays as it is.
 */
import type { MontageConfig } from "./config";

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

export type MontageNumber = keyof typeof MONTAGE_NUMBERS;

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

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 3, „3“ or „3,5“; null if it is no number. */
function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

/** "YYYY-MM-DD" and a real day, unlike 2027-02-30. */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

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

  if (Object.keys(errors).length || "error" in durations) return { errors };
  return {
    value: {
      workingWeekdays: weekdays.sort((a, b) => a - b),
      durationRules: durations.rules,
      twoTeamHalving: input.twoTeamHalving as boolean,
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

/** „24.12.2026“ */
export const formatDay = (day: string): string =>
  day.split("-").reverse().join(".");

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

/** Before and after for the Änderungsprotokoll, ready to read. */
export function montageSettingsChanges(
  before: MontageConfig,
  after: MontageConfig
): { key: string; before: unknown; after: unknown }[] {
  const weekdays = (config: MontageConfig) =>
    config.workingWeekdays.map((day) => WEEKDAY_NAMES[day - 1]);
  const closures = (config: MontageConfig) =>
    groupDays(config.additionalNonWorkingDays).map(formatPeriod);
  return [
    { key: "Arbeitstage", before: weekdays(before), after: weekdays(after) },
    {
      key: "Dauer der Montage",
      before: describeDurationRules(before.durationRules),
      after: describeDurationRules(after.durationRules),
    },
    {
      key: "Zwei Teams brauchen halb so lang",
      before: before.twoTeamHalving,
      after: after.twoTeamHalving,
    },
    ...(Object.keys(MONTAGE_NUMBERS) as MontageNumber[]).map((name) => ({
      key: `${MONTAGE_NUMBERS[name].label} (${MONTAGE_NUMBERS[name].unit})`,
      before: before[name],
      after: after[name],
    })),
    { key: "Betriebsurlaub", before: closures(before), after: closures(after) },
  ];
}
