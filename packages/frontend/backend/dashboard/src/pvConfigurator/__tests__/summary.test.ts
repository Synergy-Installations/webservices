import { describe, expect, it } from "vitest";
import { compassPoint, parseNumber } from "../summary";

describe("parseNumber", () => {
  it.each([
    ["1.200", 1200],
    ["1 200", 1200],
    ["1,200", 1200],
    ["1.234.567", 1234567],
    ["7,5", 7.5],
    ["7.5", 7.5],
    ["1.234,5", 1234.5],
    ["1,234.5", 1234.5],
    ["0", 0],
  ])("reads %s", (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it.each(["", "abc", "12 kWh", "-5", ",", "1e5"])("refuses %j", (text) => {
    expect(parseNumber(text)).toBeNull();
  });
});

describe("compassPoint", () => {
  it("names the nearest direction", () => {
    expect([0, 20, 23, 90, 180, -180, -90, -45].map(compassPoint)).toEqual([
      "south",
      "south",
      "southWest",
      "west",
      "north",
      "north",
      "east",
      "southEast",
    ]);
  });
});
