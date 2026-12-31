import { describe, expect, it } from "vitest";
import { needsOf, nextPhase } from "../customerView";
import { STEP_PHASES } from "../../templates/stepTexts";

const facts = {
  step: "Planung",
  isDone: false,
  text: { meaning: "", customer: "", phase: 1 } as never,
  offers: [],
  extras: [],
  unread: 0,
};
const text = (customer: string) =>
  ({ meaning: "", customer, phase: 1 }) as never;

describe("needsOf", () => {
  it("takes only real tasks from the text of the step", () => {
    expect(needsOf(facts)).toEqual([]);
    expect(needsOf({ ...facts, text: text("Nein, wir melden uns.") })).toEqual(
      []
    );
    expect(
      needsOf({ ...facts, text: text("Bitte den Dachplan schicken.") })
    ).toMatchObject([{ kind: "step", text: "Bitte den Dachplan schicken." }]);
    expect(
      needsOf({ ...facts, isDone: true, text: text("Bitte unterschreiben.") })
    ).toEqual([]);
  });

  it("asks a second person, and the first one only to wait", () => {
    const offer = { title: "Dach", needsSecond: true };
    expect(
      needsOf({ ...facts, offers: [{ ...offer, isMine: true }] })[0].kind
    ).toBe("approval");
    expect(
      needsOf({ ...facts, offers: [{ ...offer, isMine: false }] })[0].kind
    ).toBe("offer");
    expect(
      needsOf({ ...facts, extras: [{ needsSecond: true, isMine: true }] })
    ).toEqual([]);
  });

  it("counts in words", () => {
    expect(needsOf({ ...facts, unread: 1 })[0].text).toBe(
      "Eine neue Nachricht lesen"
    );
    expect(needsOf({ ...facts, unread: 3 })[0].text).toBe(
      "3 neue Nachrichten lesen"
    );
  });
});

describe("nextPhase", () => {
  it("is the part after this one, and nothing at the end", () => {
    expect(nextPhase(0, false)).toBe(STEP_PHASES[1]);
    expect(nextPhase(STEP_PHASES.length - 1, false)).toBeNull();
    expect(nextPhase(0, true)).toBeNull();
    expect(nextPhase(null, false)).toBeNull();
  });
});
