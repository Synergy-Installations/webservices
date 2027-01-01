/**
 * „Reicht der Preis für die geplanten Stunden?“ — the counter-calculation of
 * an offer, only for the office. Pure.
 *
 *   Kosten       = Stunden × Personen × Stundensatz + Kilometer + extern
 *   Mindestpreis = Kosten × (1 + Mindestaufschlag)
 *
 * It is compared with the price of the work (Bauleistung, Transport and
 * Organisation); material pays for itself.
 */
import {
  addMarkup,
  formatCents,
  sumCents,
  timesCents,
} from "../platform/money";
import {
  CalculationValues,
  PARTNER_SCOPES,
  PartnerScope,
} from "./calculationValues";

export interface PriceCheckInput {
  /** Per person. */
  hours: number | null;
  persons: number | null;
  /** All trips together. */
  kilometres: number;
  /** Bills of others, e.g. a crane. */
  externalCents: number;
  /** A Montagepartner does the work, this far. */
  partnerScope: PartnerScope | null;
  /** Labels of the extras of the Montagepartner that apply. */
  partnerExtras: string[];
  /** With other services in it, a price per kWp says nothing. */
  services?: readonly unknown[];
}

export const NO_PRICE_CHECK: PriceCheckInput = {
  hours: null,
  persons: null,
  kilometres: 0,
  externalCents: 0,
  partnerScope: null,
  partnerExtras: [],
};

/** Good: enough. Tight: the costs are covered. Bad: they are not. */
export type PriceLight = "good" | "tight" | "bad";

export interface PriceCheck {
  ownCents: number;
  drivingCents: number;
  /** Montagepartner and other bills. */
  externalCents: number;
  costCents: number;
  minimumCents: number;
  /** What the offer charges for the work. */
  workCents: number;
  /** Per kWp, to compare with other jobs; null without a size. */
  minimumPerKwp: number | null;
  workPerKwp: number | null;
  light: PriceLight;
  /** The result in a sentence. */
  words: string;
}

export type PriceCheckResult =
  | { check: PriceCheck; missing: [] }
  /** What has to be entered first, in words. */
  | { check: null; missing: string[] };

const LIGHT_WORDS: Record<PriceLight, (gap: string) => string> = {
  good: (gap) => `Der Preis reicht. Es bleiben ${gap} über dem Mindestpreis.`,
  tight: (gap) =>
    `Knapp: Die Kosten sind gedeckt, bis zum Mindestpreis fehlen ${gap}.`,
  bad: (gap) =>
    `Der Preis reicht nicht. Bis zu den eigenen Kosten fehlen ${gap}.`,
};

export function checkPrice(
  input: PriceCheckInput,
  values: CalculationValues,
  workCents: number,
  kwp: number | null
): PriceCheckResult {
  const missing: string[] = [];
  const partnerCents: number[] = [];
  const { hourCents, reservePercent } = values.check;
  const kmCents = values.running.km;

  if (input.partnerScope) {
    const scopeCents = values.partner.scopes[input.partnerScope];
    if (scopeCents === undefined) {
      missing.push(
        `Preis des Montagepartners „${PARTNER_SCOPES[input.partnerScope]}“`
      );
    }
    if (!kwp) missing.push("Größe der Anlage in kWp");
    if (scopeCents !== undefined && kwp) {
      partnerCents.push(timesCents(scopeCents, kwp));
      for (const extra of values.partner.extras) {
        if (!input.partnerExtras.includes(extra.label)) continue;
        partnerCents.push(
          extra.per === "kwp" ? timesCents(extra.cents, kwp) : extra.cents
        );
      }
    }
  }

  // With a Montagepartner own hours are possible, but nobody has to plan any.
  const hasHours = !!input.hours && !!input.persons;
  if (!input.partnerScope || input.hours || input.persons) {
    if (!input.hours) missing.push("geplante Stunden");
    if (!input.persons) missing.push("Zahl der Personen");
  }
  if (hasHours && hourCents === null) missing.push("Stundensatz");
  if (input.kilometres > 0 && kmCents === undefined) {
    missing.push("Preis je km");
  }
  if (reservePercent === null) missing.push("Mindestaufschlag");
  if (missing.length) {
    return { check: null, missing: Array.from(new Set(missing)) };
  }

  const ownCents = hasHours
    ? timesCents(hourCents!, input.hours! * input.persons!)
    : 0;
  const drivingCents =
    input.kilometres > 0 ? timesCents(kmCents!, input.kilometres) : 0;
  const externalCents = sumCents([...partnerCents, input.externalCents]);
  const costCents = sumCents([ownCents, drivingCents, externalCents]);
  const minimumCents = addMarkup(costCents, reservePercent!);
  const light: PriceLight =
    workCents >= minimumCents
      ? "good"
      : workCents >= costCents
        ? "tight"
        : "bad";
  const gap =
    light === "good"
      ? workCents - minimumCents
      : (light === "tight" ? minimumCents : costCents) - workCents;
  const perKwp = (cents: number) =>
    kwp && !input.services?.length ? Math.round(cents / kwp) : null;
  return {
    check: {
      ownCents,
      drivingCents,
      externalCents,
      costCents,
      minimumCents,
      workCents,
      minimumPerKwp: perKwp(minimumCents),
      workPerKwp: perKwp(workCents),
      light,
      words: LIGHT_WORDS[light](formatCents(gap)),
    },
    missing: [],
  };
}
