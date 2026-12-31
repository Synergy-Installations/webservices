import { describe, expect, it } from "vitest";
import { EMPTY_CALCULATION } from "../calculation";
import type { OfferLine } from "../lines";
import { offerKwp } from "../plantSize";

const line = (unit: string, quantity: number) =>
  ({ unit, quantity }) as OfferLine;

describe("offerKwp", () => {
  it("is what the offer was calculated with", () => {
    const calculation = { ...EMPTY_CALCULATION, kwp: 12.5 };
    expect(offerKwp({ calculation, lines: [line("kwp", 10)] })).toBe(12.5);
  });

  it("comes from the lines in kWp of an offer written by hand", () => {
    const read = (...lines: OfferLine[]) =>
      offerKwp({ calculation: null, lines });
    expect(read(line("kwp", 10), line("piece", 25), line("kwp", 10))).toBe(10);
    expect(read(line("kwp", 10), line("kwp", 4))).toBe(0);
    expect(read(line("piece", 25))).toBe(0);
  });
});
