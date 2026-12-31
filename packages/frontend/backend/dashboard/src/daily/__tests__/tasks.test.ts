import { describe, expect, it } from "vitest";
import { nextDueDate, parseTask, readTaskFilters } from "../tasks";

describe("a task", () => {
  it("needs a title, and a first day if it repeats", () => {
    expect(parseTask({ title: " ", repeat: "weekly", assigneeId: "x" })).toEqual(
      {
        errors: {
          title: "Bitte schreiben, was zu tun ist.",
          assigneeId: "Diese Person gibt es nicht.",
          dueDate: "Was sich wiederholt, braucht einen ersten Tag.",
        },
      }
    );
    expect(parseTask({ title: "Kabel  bestellen", repeat: "nie" })).toEqual({
      value: {
        title: "Kabel bestellen",
        note: "",
        submitId: null,
        assigneeId: null,
        dueDate: null,
        repeat: null,
      },
    });
  });
});

describe("the next time", () => {
  const next = (
    dueDate: string,
    repeat: Parameters<typeof nextDueDate>[0]["repeat"],
    today: string,
    dayOfMonth = Number(dueDate.slice(8))
  ) => nextDueDate({ dueDate, repeat, dayOfMonth }, today);

  it("is counted from the day it was due", () => {
    expect(next("2027-03-01", "weekly", "2027-02-26")).toBe("2027-03-08");
    expect(next("2027-03-01", "twoWeeks", "2027-03-02")).toBe("2027-03-15");
    expect(next("2027-03-01", "yearly", "2027-03-01")).toBe("2028-03-01");
  });

  it("comes once after a long time, not for every week", () => {
    expect(next("2027-01-04", "weekly", "2027-03-03")).toBe("2027-03-08");
    expect(next("2020-01-01", "daily", "2027-03-03")).toBe("2027-03-04");
  });

  it("goes over the weekend and to the end of short months", () => {
    // A Friday.
    expect(next("2027-03-05", "weekdays", "2027-03-05")).toBe("2027-03-08");
    expect(next("2027-01-31", "monthly", "2027-01-31")).toBe("2027-02-28");
    expect(next("2027-02-28", "monthly", "2027-02-28", 31)).toBe("2027-03-31");
    expect(next("2027-11-30", "quarterly", "2027-11-30")).toBe("2028-02-29");
  });
});

describe("remembered filters", () => {
  it("fall back to one's own open tasks", () => {
    const standard = { who: "me", due: "any", project: "any", done: false };
    expect(readTaskFilters(null)).toEqual(standard);
    expect(readTaskFilters({ who: "$ne", due: "x", done: "yes" })).toEqual(
      standard
    );
    expect(readTaskFilters({ who: "all", due: "week", done: "1" })).toEqual({
      ...standard,
      who: "all",
      due: "week",
      done: true,
    });
  });
});
