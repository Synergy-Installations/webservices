import { describe, expect, it } from "vitest";
import {
  deleteFrom,
  isKeptTimeOver,
  isSameName,
  keptUntil,
  splitList,
  whyNoClosing,
  whyNoDeletion,
} from "../closing";

const NOW = new Date("2026-06-15T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY);
const asked = { deleteFrom: inDays(-1) };

describe("closing a company", () => {
  it("waits as long as it is set", () => {
    expect(deleteFrom(NOW, 30)).toEqual(inDays(30));
  });

  it("needs the subscription to end first", () => {
    expect(whyNoClosing(null)).toBeNull();
    expect(whyNoClosing({ isRunning: true, isCancelled: false })).toMatch(
      /Abo/
    );
    expect(whyNoClosing({ isRunning: true, isCancelled: true })).toBeNull();
    expect(whyNoClosing({ isRunning: false, isCancelled: false })).toBeNull();
  });

  it("is deleted only if asked for, after the time, and once", () => {
    const why = (
      closing: { deleteFrom: Date } | null,
      deletion: Parameters<typeof whyNoDeletion>[0]["deletion"] = null,
      plan: Parameters<typeof whyNoDeletion>[0]["plan"] = null
    ) => whyNoDeletion({ closing, deletion, plan }, NOW);
    expect(why(null)).toMatch(/Administratoren/);
    expect(why({ deleteFrom: inDays(3) })).toBe(
      "Bis 18.06.2026 kann die Firma es sich noch anders überlegen."
    );
    expect(why(asked, null, { isRunning: true, isCancelled: false })).toMatch(
      /Abo/
    );
    expect(why(asked)).toBeNull();
    // Interrupted: goes on.
    expect(why(asked, { finishedAt: null, keptUntil: null })).toBeNull();
    expect(
      why(null, { finishedAt: inDays(-10), keptUntil: "2033-12-31" })
    ).toMatch(/31\.12\.2033/);
    expect(
      why(null, { finishedAt: inDays(-10), keptUntil: "2026-06-14" })
    ).toBeNull();
    expect(why(null, { finishedAt: inDays(-10), keptUntil: null })).toMatch(
      /nichts mehr/
    );
  });

  it("keeps invoices for seven years from the end of the year on", () => {
    expect(keptUntil(NOW)).toBe("2033-12-31");
    // New Year in Vienna, still the old year elsewhere.
    expect(keptUntil(new Date("2026-12-31T23:30:00Z"))).toBe("2034-12-31");
    expect(isKeptTimeOver("2026-06-15", NOW)).toBe(false);
    expect(isKeptTimeOver("2026-06-14", NOW)).toBe(true);
    expect(isKeptTimeOver(null, NOW)).toBe(false);
  });

  it("wants the name of the company typed", () => {
    expect(isSameName(" zaun  muster ", "Zaun Muster")).toBe(true);
    expect(isSameName("Zaun", "Zaun Muster")).toBe(false);
    expect(isSameName("", "")).toBe(false);
  });

  it("shows an area in both lists if a part of it stays", () => {
    const drafts = { name: "Rechnungen", goes: 1, stays: 4, why: "Pflicht" };
    const steps = { name: "Schritte", goes: 9, stays: 0, why: "" };
    expect(splitList([drafts, steps])).toEqual({
      goes: [drafts, steps],
      stays: [drafts],
    });
  });
});
