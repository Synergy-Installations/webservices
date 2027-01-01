import { describe, expect, it } from "vitest";
import type { ProcessRunView } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { daysSince, needsSomebody, runSentence } from "../runWords";

const NOW = new Date("2027-03-29T08:00:00Z");
const current = (
  more: Partial<NonNullable<ProcessRunView["current"]>> = {}
): NonNullable<ProcessRunView["current"]> => ({
  words: "Warten, bis alles Angeforderte da ist",
  waitsFor: "requests",
  since: "2027-03-26T20:00:00Z",
  lateAt: null,
  dueAt: null,
  question: "",
  ...more,
});
const run = (more: Partial<ProcessRunView> = {}) => ({
  state: "waiting" as const,
  current: current(),
  note: "",
  endedAt: null,
  ...more,
});

describe("how long it has been waiting", () => {
  it("counts nights, also when the clocks change", () => {
    // 28.03.2027: the day with 23 hours.
    expect(daysSince("2027-03-27T22:30:00Z", NOW)).toBe(2);
    expect(daysSince("2027-03-28T23:30:00Z", NOW)).toBe(0);
    expect(daysSince("2027-04-02T08:00:00Z", NOW)).toBe(0);
  });
});

describe("the sentence of a run", () => {
  it("says what it waits for, and since when", () => {
    expect(runSentence(run(), NOW)).toBe(
      "Warten, bis alles Angeforderte da ist, seit 3 Tagen"
    );
  });

  it("asks the question of an approval", () => {
    const asking = run({
      current: current({ waitsFor: "approval", question: "Passt das so?" }),
    });
    expect(runSentence(asking, NOW)).toBe("Passt das so?");
    expect(needsSomebody(asking)).toBe(true);
    expect(needsSomebody(run())).toBe(false);
  });

  it("says why it is stuck, and when it ended", () => {
    expect(
      runSentence(run({ state: "stuck", note: "Angebote sind aus." }), NOW)
    ).toBe("Angebote sind aus.");
    expect(
      runSentence(
        run({ state: "done", current: null, endedAt: "2027-03-28T10:00:00Z" }),
        NOW
      )
    ).toMatch(/^Fertig · .*28/);
  });
});
