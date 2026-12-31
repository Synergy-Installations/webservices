import { describe, expect, it } from "vitest";
import {
  ClosingEntry,
  closedSince,
  ClosingFacts,
  closingChecks,
  missingWords,
  parseClosing,
} from "../closing";

const facts = (change: Partial<ClosingFacts> = {}): ClosingFacts => ({
  tasks: { total: 4, open: 0, withoutPhoto: 0 },
  extraServices: {
    total: 1,
    unchecked: 0,
    withoutPrice: 0,
    waitingForCustomer: 0,
  },
  isReportReleased: true,
  isHandoverReleased: true,
  ...change,
});

const entry = (change: Partial<ClosingEntry> = {}): ClosingEntry => ({
  action: "close",
  at: new Date("2027-03-01T10:00:00Z"),
  by: "a".repeat(24),
  reason: "",
  missing: [],
  ...change,
});

describe("closingChecks", () => {
  it("is done when everything is there", () => {
    const checks = closingChecks(facts(), () => true);
    expect(checks.map(({ key }) => key)).toEqual([
      "tasks",
      "photos",
      "extraServices",
      "report",
      "handover",
    ]);
    expect(missingWords(checks)).toEqual([]);
  });

  it("names what is missing", () => {
    const checks = closingChecks(
      facts({
        tasks: { total: 4, open: 1, withoutPhoto: 2 },
        extraServices: {
          total: 3,
          unchecked: 1,
          withoutPrice: 1,
          waitingForCustomer: 0,
        },
        isReportReleased: false,
        isHandoverReleased: false,
      }),
      () => true
    );
    expect(missingWords(checks)).toEqual([
      "Aufgaben: 1 Aufgabe ist offen",
      "Fotos: 2 Fotos fehlen",
      "Zusatzleistungen: 1 noch nicht geprüft, 1 ohne Preis",
      "Arbeitsdokumentation: Noch nicht freigegeben",
      "Abschlussmappe: Der Kunde sieht sie noch nicht",
    ]);
  });

  it("leaves out what is switched off", () => {
    const checks = closingChecks(
      facts({ isReportReleased: false }),
      (feature) => feature === "stepTasks"
    );
    expect(checks.map(({ key }) => key)).toEqual(["tasks", "photos"]);
  });
});

describe("parseClosing", () => {
  it("closes without a reason only if nothing is missing", () => {
    expect(
      parseClosing({ action: "close" }, { isClosed: false, missing: [] })
    ).toEqual({ value: { action: "close", reason: "", missing: [] } });
    expect(
      parseClosing({ action: "close" }, { isClosed: false, missing: ["Fotos"] })
    ).toHaveProperty("error");
    expect(
      parseClosing(
        { action: "close", reason: " Kunde ist verreist " },
        { isClosed: false, missing: ["Fotos"] }
      )
    ).toEqual({
      value: {
        action: "close",
        reason: "Kunde ist verreist",
        missing: ["Fotos"],
      },
    });
  });

  it("does not close twice or open what is open", () => {
    const state = { isClosed: true, missing: [] };
    expect(parseClosing({ action: "close" }, state)).toHaveProperty("error");
    expect(parseClosing({ action: "reopen" }, state)).toHaveProperty("value");
    expect(
      parseClosing({ action: "reopen" }, { ...state, isClosed: false })
    ).toHaveProperty("error");
    expect(parseClosing(null, state)).toHaveProperty("error");
  });
});

it("is closed only by the last entry", () => {
  expect(closedSince([])).toBeNull();
  expect(closedSince([entry()])).not.toBeNull();
  expect(closedSince([entry(), entry({ action: "reopen" })])).toBeNull();
});
