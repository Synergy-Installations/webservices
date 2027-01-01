import { describe, expect, it } from "vitest";
import {
  type RunState,
  RUN_STATES,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import { asWritten } from "@com.synergy/frontend-backend-dashboard/language/translate";
import { countLines, countText, percentOf, TONES } from "../texts";

const t = asWritten;

describe("what an import did", () => {
  it("names only what there is", () => {
    expect(countText(t, { created: 143, changed: 12 })).toBe(
      "143 neu, 12 ergänzt"
    );
    expect(countText(t, { created: 0, changed: 1 })).toBe("1 ergänzt");
    expect(countText(t, { created: 0, changed: 0 })).toBe("");
  });

  it("leaves out kinds without a number", () => {
    const lines = countLines(t, {
      contact: { created: 2, changed: 0 },
      project: { created: 0, changed: 0 },
    });
    expect(lines.map(({ target, text }) => [target, text])).toEqual([
      ["contact", "2 neu"],
    ]);
  });
});

describe("how far it is", () => {
  const at = (state: RunState, done: number, total: number) =>
    percentOf({ state, progress: { done, total } });

  it("counts only while something is going on", () => {
    expect(at("applying", 50, 200)).toBe(25);
    expect(at("applying", 300, 200)).toBe(100);
    expect(at("done", 200, 200)).toBeNull();
    expect(at("opening", 0, 0)).toBeNull();
    expect(percentOf({ state: "applying", progress: null })).toBeNull();
  });

  it("has a colour for every state", () => {
    expect(Object.keys(TONES).sort()).toEqual(Object.keys(RUN_STATES).sort());
  });
});
