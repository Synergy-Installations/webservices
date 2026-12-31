import { afterEach, describe, expect, it, vi } from "vitest";
import { wordsIn } from "../../language/serverLanguage";
import {
  asShownHere,
  ENGLISH_PLAN_HINTS,
  PLAN_HINT,
  PLAN_HINT_FOR_OTHERS,
} from "../planHint";

const REFUSED = {
  success: false,
  message: `Damit wäre die Grenze Ihres Pakets überschritten (5 GB). ${PLAN_HINT_FOR_OTHERS}`,
  fields: { domain: `Das ist nicht enthalten. ${PLAN_HINT}` },
  count: 3,
};

describe("the hint where to change the plan", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays in a browser and on the server", () => {
    expect(asShownHere(REFUSED)).toBe(REFUSED);
    vi.stubGlobal("window", {});
    expect(asShownHere(REFUSED)).toBe(REFUSED);
  });

  it("is left out in the apps, the rest of the sentence stays", () => {
    vi.stubGlobal("window", { __SYNERGIE_APP__: { platform: "ios" } });
    expect(asShownHere(REFUSED)).toEqual({
      success: false,
      message: "Damit wäre die Grenze Ihres Pakets überschritten (5 GB).",
      fields: { domain: "Das ist nicht enthalten." },
      count: 3,
    });
    const t = wordsIn("en");
    expect([PLAN_HINT, PLAN_HINT_FOR_OTHERS].map((hint) => t(hint))).toEqual(
      ENGLISH_PLAN_HINTS
    );
    expect(
      asShownHere({ error: `That is too much. ${t(PLAN_HINT_FOR_OTHERS)}` })
    ).toEqual({ error: "That is too much." });
    const list = [{ message: PLAN_HINT }];
    expect(asShownHere(list)).toBe(list);
    expect(asShownHere(null)).toBeNull();
  });
});
