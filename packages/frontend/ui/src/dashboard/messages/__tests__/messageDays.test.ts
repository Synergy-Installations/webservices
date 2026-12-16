import { describe, expect, it } from "vitest";
import { dayLabel, groupByDay, messageTime } from "../messageDays";

// Local dates: the labels follow the clock of the reader.
const now = new Date(2026, 11, 15, 9, 30);

describe("dayLabel", () => {
  it("names today and yesterday", () => {
    expect(dayLabel(new Date(2026, 11, 15, 0, 5), now)).toBe("Heute");
    expect(dayLabel(new Date(2026, 11, 14, 23, 55), now)).toBe("Gestern");
  });

  it("finds yesterday across the turn of the year", () => {
    expect(dayLabel(new Date(2025, 11, 31, 12), new Date(2026, 0, 1, 8))).toBe(
      "Gestern"
    );
  });

  it("writes the date for older days, with the year only if it differs", () => {
    const thisYear = dayLabel(new Date(2026, 11, 8, 12), now);
    expect(thisYear).toContain("Dienstag");
    expect(thisYear).toContain("Dezember");
    expect(thisYear).not.toContain("2026");
    expect(dayLabel(new Date(2025, 4, 3, 12), now)).toContain("2025");
  });

  it("is empty for a broken date", () => {
    expect(dayLabel("kein Datum", now)).toBe("");
    expect(messageTime("kein Datum")).toBe("");
  });
});

describe("groupByDay", () => {
  it("starts a new group where the day changes and keeps the order", () => {
    const days = groupByDay(
      [
        { id: "a", createdAt: new Date(2026, 11, 14, 8) },
        { id: "b", createdAt: new Date(2026, 11, 14, 18) },
        { id: "c", createdAt: new Date(2026, 11, 15, 7) },
      ],
      now
    );
    expect(days.map((day) => day.label)).toEqual(["Gestern", "Heute"]);
    expect(days.map((day) => day.messages.map((m) => m.id))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  it("returns nothing for no messages", () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});
