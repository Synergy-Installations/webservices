import { describe, expect, it } from "vitest";
import { todayInVienna } from "../../platform/inputs";
import {
  addDays,
  byDueDate,
  doneStepIds,
  dueLabel,
  dueState,
  endOfWeek,
  parseStepPlan,
} from "../stepDue";
import { movedStep, stepPlaces } from "../stepOrder";

describe("dueState", () => {
  // Thursday
  const today = "2027-01-07";

  it("sorts a date into what matters now", () => {
    const state = (dueDate: unknown) => dueState({ dueDate }, today);
    expect(state("2027-01-06")).toBe("overdue");
    expect(state(today)).toBe("today");
    expect(state("2027-01-08")).toBe("week");
    expect(state("2027-01-10")).toBe("week");
    expect(state("2027-01-11")).toBe("later");
    expect(state(null)).toBe("none");
    expect(state("2027-02-30")).toBe("none");
  });

  it("a finished step is never late", () => {
    expect(dueState({ dueDate: "2020-01-01", isDone: true }, today)).toBe(
      "none"
    );
  });

  it("around midnight the day in Austria counts", () => {
    // 23:30 UTC on the 6th is 00:30 on the 7th in Vienna.
    const now = new Date("2027-01-06T23:30:00Z");
    expect(dueState({ dueDate: "2027-01-06" }, todayInVienna(now))).toBe(
      "overdue"
    );
    const before = new Date("2027-01-06T22:59:00Z");
    expect(dueState({ dueDate: "2027-01-06" }, todayInVienna(before))).toBe(
      "today"
    );
  });

  it("summer time does not move a day", () => {
    // 28.03.2027, 31.10.2027: the clocks change.
    expect(todayInVienna(new Date("2027-03-27T23:30:00Z"))).toBe("2027-03-28");
    expect(todayInVienna(new Date("2027-03-28T22:30:00Z"))).toBe("2027-03-29");
    expect(todayInVienna(new Date("2027-10-30T22:30:00Z"))).toBe("2027-10-31");
    expect(todayInVienna(new Date("2027-10-31T22:30:00Z"))).toBe("2027-10-31");
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(addDays("2027-10-30", 2)).toBe("2027-11-01");
    expect(addDays("2026-12-30", 2)).toBe("2027-01-01");
  });

  it("a week ends on Sunday", () => {
    expect(endOfWeek("2027-01-04")).toBe("2027-01-10");
    expect(endOfWeek("2027-01-10")).toBe("2027-01-10");
  });

  it("says it in words", () => {
    expect(dueLabel("2027-01-06", today)).toBe("Überfällig seit 06.01.2027");
    expect(dueLabel(today, today)).toBe("Heute fällig");
    expect(dueLabel("2027-01-09", today)).toBe("Fällig am 09.01.2027");
    expect(dueLabel(null, today)).toBe("");
  });
});

describe("parseStepPlan", () => {
  it("changes only what is sent", () => {
    expect(parseStepPlan({})).toEqual({ value: {} });
    expect(parseStepPlan({ dueDate: "2027-01-07" })).toEqual({
      value: { dueDate: "2027-01-07" },
    });
    expect(parseStepPlan({ dueDate: "", assigneeId: null })).toEqual({
      value: { dueDate: null, assigneeId: null },
    });
    expect(parseStepPlan({ dueDate: "morgen" })).toHaveProperty("error");
    expect(parseStepPlan({ assigneeId: { $ne: 1 } })).toHaveProperty("error");
  });
});

describe("doneStepIds", () => {
  it("are the steps before the current one of their Anfrage", () => {
    const steps = [
      { _id: "b", submitId: "x", order: 2 },
      { _id: "a", submitId: "x", order: 1 },
      { _id: "c", submitId: "x", order: 3 },
      { _id: "d", submitId: "y", order: 1 },
    ];
    const done = doneStepIds(
      steps,
      new Map([
        ["x", "c"],
        ["y", null],
      ])
    );
    expect(Array.from(done)).toEqual(["a", "b"]);
    expect(doneStepIds(steps, new Map([["x", "gone"]])).size).toBe(0);
  });

  it("the most urgent comes first", () => {
    const list = [
      { dueDate: null },
      { dueDate: "2027-02-01" },
      { dueDate: "2027-01-01" },
    ];
    expect([...list].sort(byDueDate).map((s) => s.dueDate)).toEqual([
      "2027-01-01",
      "2027-02-01",
      null,
    ]);
  });
});

describe("moving steps", () => {
  it("by one place", () => {
    expect(movedStep(["a", "b", "c"], "b", "up")).toEqual(["b", "a", "c"]);
    expect(movedStep(["a", "b", "c"], "b", "down")).toEqual(["a", "c", "b"]);
    expect(movedStep(["a", "b"], "a", "up")).toBeNull();
    expect(movedStep(["a", "b"], "b", "down")).toBeNull();
    expect(movedStep(["a", "b"], "x", "up")).toBeNull();
  });

  it("only with exactly the steps there are", () => {
    expect(stepPlaces(["b", "a"], ["a", "b"])).toEqual([
      { id: "b", order: 1 },
      { id: "a", order: 2 },
    ]);
    expect(stepPlaces(["a"], ["a", "b"])).toBeNull();
    expect(stepPlaces(["a", "a"], ["a", "b"])).toBeNull();
    expect(stepPlaces(["a", "x"], ["a", "b"])).toBeNull();
    expect(stepPlaces("a", ["a"])).toBeNull();
  });
});
