/**
 * What all products of the Berater share: ranges instead of single numbers,
 * and the basis of each number (source, assumption or not, date). The guide
 * values themselves are in one file per product (*Values.ts). Pure.
 */
import type { Provenance } from "../platform/provenance";

/** Never one number: from and to. */
export interface Range {
  from: number;
  to: number;
}

/**
 * What a number rests on. The sentence about it is
 * `LandingPage.Adviser.basis.<key>` in the messages, filled with `values`.
 */
export interface Basis extends Provenance {
  key: string;
  values?: Record<string, number>;
  /** Page to look it up. */
  url?: string;
}

/** Day the guide values of all products were looked up. */
export const CHECKED_ON = "2026-12-30";

/** No source we could name: shown to the visitor as an assumption. */
export const assumption = (
  key: string,
  values?: Record<string, number>
): Basis => ({
  key,
  values,
  source: "SYNERGIE",
  assumed: true,
  asOf: CHECKED_ON,
});

export type FigureUnit = "kwh" | "kw" | "euro" | "percent" | "storageKwh";

export interface Figure {
  /** `LandingPage.Adviser.figures.<key>` */
  key: string;
  range: Range;
  unit: FigureUnit;
  /** Assumption, source and date of everything this number rests on. */
  bases: Basis[];
}

const STEPS: Record<FigureUnit, number> = {
  kwh: 100,
  kw: 1,
  euro: 10,
  percent: 5,
  storageKwh: 0.5,
};

/** Rounded outwards, so that rounding never makes a range look more exact. */
export function figure(
  key: string,
  range: Range,
  unit: FigureUnit,
  bases: Basis[]
): Figure {
  // Small amounts of money would otherwise be rounded away.
  const step = unit === "euro" && range.to < 50 ? 5 : STEPS[unit];
  // Tiny leftovers of the calculation must not push a number one step on.
  const steps = (value: number) => Number((value / step).toFixed(6));
  return {
    key,
    unit,
    bases,
    range: {
      from: Math.floor(steps(range.from)) * step + 0,
      to: Math.ceil(steps(range.to)) * step + 0,
    },
  };
}

export const scale = (range: Range, factor: number): Range => ({
  from: range.from * factor,
  to: range.to * factor,
});

/** Smallest and largest product of two ranges without negative numbers. */
export const times = (a: Range, b: Range): Range => ({
  from: a.from * b.from,
  to: a.to * b.to,
});

/** Smallest and largest quotient: a small divisor makes a large result. */
export const divide = (a: Range, b: Range): Range => ({
  from: a.from / b.to,
  to: a.to / b.from,
});

export const middle = ({ from, to }: Range): number => (from + to) / 2;
