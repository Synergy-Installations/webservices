import { describe, expect, it } from "vitest";
import { mayRemindAt, reminderFor } from "../reminders";
import { asked } from "./fixtures";

const SETTINGS = { remindBefore: 1, remindEvery: 3, remindCount: 2 };
const at = (today: string, more: Parameters<typeof asked>[0] = {}) =>
  reminderFor(asked({ dueDate: "2027-01-19", ...more }), SETTINGS, today);

describe("reminding", () => {
  it("does so once before the deadline and after it", () => {
    expect(at("2027-01-12")).toBeNull();
    expect(at("2027-01-17")).toBeNull();
    expect(at("2027-01-18")).toBe("soon");
    expect(at("2027-01-18", { remindedOn: "2027-01-18" })).toBeNull();
    expect(at("2027-01-19", { remindedOn: "2027-01-18" })).toBeNull();
    expect(at("2027-01-20", { remindedOn: "2027-01-18" })).toBe("late");
  });

  it("keeps its distance, and tells the office after the last one", () => {
    const once = { reminders: 1, remindedOn: "2027-01-20" };
    expect(at("2027-01-22", once)).toBeNull();
    expect(at("2027-01-23", once)).toBe("late");
    const twice = { reminders: 2, remindedOn: "2027-01-23" };
    expect(at("2027-01-25", twice)).toBeNull();
    expect(at("2027-01-26", twice)).toBe("giveUp");
    expect(at("2027-01-27", { ...twice, gaveUpOn: "2027-01-26" })).toBeNull();
  });

  it("never does once it is there or not needed", () => {
    for (const state of ["answered", "accepted", "withdrawn"] as const) {
      expect(at("2027-02-20", { state })).toBeNull();
    }
    expect(at("2027-01-20", { state: "again", askedOn: "2027-01-20" })).toBe(
      null
    );
  });

  it("works without a deadline, from the day somebody was asked", () => {
    expect(at("2027-01-14", { dueDate: null })).toBeNull();
    expect(at("2027-01-15", { dueDate: null })).toBe("late");
  });

  it("can be switched off", () => {
    const off = { remindBefore: 0, remindEvery: 3, remindCount: 0 };
    const request = asked({ dueDate: "2027-01-19" });
    expect(reminderFor(request, off, "2027-01-18")).toBeNull();
    expect(reminderFor(request, off, "2027-01-20")).toBe("giveUp");
  });

  it("is never at night", () => {
    expect(mayRemindAt(9, 9)).toBe(true);
    expect(mayRemindAt(8, 9)).toBe(false);
    expect(mayRemindAt(3, 0)).toBe(false);
    expect(mayRemindAt(20, 9)).toBe(false);
    expect(mayRemindAt(23, 22)).toBe(false);
  });
});
