import { describe, expect, it } from "vitest";
import {
  addMarkup,
  centsToInput,
  formatCents,
  isCents,
  parseEuro,
  parseTax,
  percentOf,
  roundCents,
  sumCents,
  timesCents,
  totalsOf,
} from "../money";

describe("rounding", () => {
  it.each([
    [0.4, 0],
    [0.5, 1],
    [1.5, 2],
    [2.5, 3],
    [-2.5, -3],
    [-0.2, 0],
    // 1.005 * 100 is 100.49999999999999 in the computer.
    [1.005 * 100, 101],
    [8.165 * 1000, 8165],
  ])("rounds %d cents to %d", (cents, rounded) => {
    expect(Object.is(roundCents(cents), rounded)).toBe(true);
  });

  it("refuses what is no amount", () => {
    for (const value of [NaN, Infinity, 1e15]) {
      expect(() => roundCents(value)).toThrow(RangeError);
    }
    expect(() => sumCents([100, 0.5])).toThrow(RangeError);
    expect(isCents("100")).toBe(false);
  });
});

describe("calculating", () => {
  it("multiplies by a quantity", () => {
    // 12,5 m at 3,21 € are 40,125 €.
    expect(timesCents(321, 12.5)).toBe(4013);
    // 0,1 + 0,2 style: 3 × 1,10 €.
    expect(timesCents(110, 3)).toBe(330);
    expect(timesCents(333, 0)).toBe(0);
  });

  it("adds a markup", () => {
    expect(addMarkup(10_000, 12)).toBe(11_200);
    // 19,99 € and 15 % are 22,9885 €.
    expect(addMarkup(1999, 15)).toBe(2299);
    expect(addMarkup(1000, 0)).toBe(1000);
  });

  it("adds up", () => {
    expect(sumCents([])).toBe(0);
    expect(sumCents([10, 20, -5])).toBe(25);
  });

  it("takes the tax once from the sum", () => {
    // Line by line 3 × 20 % of 0,33 € would be 0,21 €.
    expect(totalsOf([33, 33, 33], { rate: 20 })).toEqual({
      netCents: 99,
      taxCents: 20,
      grossCents: 119,
    });
    expect(totalsOf([100_000], { rate: 0, reason: "Muster" })).toEqual({
      netCents: 100_000,
      taxCents: 0,
      grossCents: 100_000,
    });
    expect(percentOf(12_345, 20)).toBe(2469);
  });
});

describe("showing and reading", () => {
  it.each([
    [0, "0,00 €"],
    [5, "0,05 €"],
    [123_450, "1.234,50 €"],
    [100_000_000, "1.000.000,00 €"],
    [99_999, "999,99 €"],
    [-123_450, "-1.234,50 €"],
  ])("shows %d as %s and reads it back", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
    expect(parseEuro(text)).toBe(cents);
    expect(parseEuro(centsToInput(cents))).toBe(cents);
  });

  it.each([
    ["1234,5", 123_450],
    ["1234.50", 123_450],
    ["1.234", 123_400],
    ["12.345.678,90", 1_234_567_890],
    [" 7 € ", 700],
    ["0,1", 10],
  ])("reads „%s“", (text, cents) => {
    expect(parseEuro(text)).toBe(cents);
  });

  it.each([
    [""],
    ["abc"],
    ["1,234"],
    ["1,2,3"],
    ["12.34,5"],
    ["1.23.4"],
    ["1e5"],
    ["--5"],
    ["99999999999999"],
    [null],
    [12],
  ])("does not guess with %j", (text) => {
    expect(parseEuro(text)).toBeNull();
  });
});

describe("parseTax", () => {
  it("knows 20 % and 0 % with a reason", () => {
    expect(parseTax({ rate: 20, reason: "x" })).toEqual({ tax: { rate: 20 } });
    expect(parseTax({ rate: 0, reason: " Reverse Charge " })).toEqual({
      tax: { rate: 0, reason: "Reverse Charge" },
    });
  });

  it.each([
    [{ rate: 0 }],
    [{ rate: 0, reason: "  " }],
    [{ rate: 0, reason: "x".repeat(201) }],
    [{ rate: 10 }],
    [{ rate: "20" }],
    [null],
  ])("refuses %j", (tax) => {
    expect(parseTax(tax)).toEqual({ error: expect.any(String) });
  });
});
