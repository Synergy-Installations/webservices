import { describe, expect, it } from "vitest";
import { todayInVienna } from "../inputs";
import {
  ageInDays,
  describeProvenance,
  hasProvenance,
  parseProvenance,
  requireProvenance,
} from "../provenance";

const LIST = { source: "Musterpreisliste", assumed: false, asOf: "2027-01-03" };

describe("parseProvenance", () => {
  it("keeps source, assumption and date", () => {
    expect(
      parseProvenance(
        { ...LIST, source: " Musterpreisliste ", extra: 1 },
        "2027-01-03"
      )
    ).toEqual({ value: LIST });
  });

  it.each([
    [{ ...LIST, source: " " }],
    [{ ...LIST, source: "x".repeat(201) }],
    [{ ...LIST, assumed: undefined }],
    [{ ...LIST, assumed: "nein" }],
    [{ ...LIST, asOf: "03.01.2027" }],
    [{ ...LIST, asOf: "2027-02-30" }],
    [{ ...LIST, asOf: "2027-01-04" }],
    [null],
  ])("refuses %j", (value) => {
    expect(parseProvenance(value, "2027-01-03")).toEqual({
      error: expect.any(String),
    });
  });
});

it("never uses a number without its source", () => {
  expect(hasProvenance(LIST)).toBe(true);
  expect(requireProvenance({ ...LIST, cents: 100 }, "Modul").cents).toBe(100);
  expect(() => requireProvenance({ cents: 100 } as never, "Modul")).toThrow(
    "Modul"
  );
  expect(() => requireProvenance(null, "Modul")).toThrow("Modul");
});

it("says where a number comes from", () => {
  expect(describeProvenance(LIST)).toBe("Musterpreisliste, Stand 03.01.2027");
  expect(describeProvenance({ ...LIST, assumed: true })).toBe(
    "Musterpreisliste, Stand 03.01.2027 (Annahme)"
  );
});

it("knows how old a number is", () => {
  expect(ageInDays(LIST, "2027-01-03")).toBe(0);
  expect(ageInDays(LIST, "2027-02-02")).toBe(30);
  expect(ageInDays(LIST, "2026-12-31")).toBe(0);
});

it("counts the day in Austria, not in London", () => {
  expect(todayInVienna(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
});
