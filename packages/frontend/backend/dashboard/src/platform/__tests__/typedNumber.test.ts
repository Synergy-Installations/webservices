import { describe, expect, it } from "vitest";
import { readTypedNumber } from "../inputs";

describe("a typed number", () => {
  it.each([
    ["4.350", 4350],
    ["12.345.678,9", 12345678.9],
    ["12 400", 12400],
    ["12’400", 12400],
    ["4,350", 4.35],
    ["4.35", 4.35],
    ["0.125", 0.125],
    ["4.3500", 4.35],
    ["-1.000", -1000],
    ["4.350 kWh", null],
    ["1.2.3", null],
    ["", null],
  ])("in German: %s", (typed, number) => {
    expect(readTypedNumber(typed)).toBe(number);
  });

  it.each([
    ["4,350", 4350],
    ["4.350", 4.35],
    ["12,345.5", 12345.5],
    ["4,5", 4.5],
  ])("in English: %s", (typed, number) => {
    expect(readTypedNumber(typed, "en")).toBe(number);
  });

  it("leaves real numbers alone", () => {
    expect(readTypedNumber(4.355)).toBe(4.355);
    expect(readTypedNumber(Number.NaN)).toBeNull();
  });
});
