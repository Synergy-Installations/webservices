import { describe, expect, it } from "vitest";
import {
  bookingProblem,
  eventPrefix,
  groupAppointments,
  powerLabel,
} from "../bookingTexts";

describe("groupAppointments", () => {
  const booking = (name: string, ...workingDays: string[]) => ({
    name,
    workingDays,
  });

  it("sorts by the next day of work: today, this week, later", () => {
    const groups = groupAppointments(
      [
        booking("over", "2027-01-12"),
        booking("next week", "2027-01-18"),
        booking("sunday", "2027-01-17"),
        booking("goes on today", "2027-01-12", "2027-01-13", "2027-01-14"),
        booking("pauses today", "2027-01-12", "2027-01-15"),
        booking("next year", "2028-01-03"),
      ],
      "2027-01-13" // Wednesday
    );
    const names = (list: { name: string }[]) => list.map(({ name }) => name);
    expect({
      today: names(groups.today),
      week: names(groups.week),
      later: names(groups.later),
    }).toEqual({
      today: ["goes on today"],
      week: ["pauses today", "sunday"],
      later: ["next week", "next year"],
    });
  });

  it("ends the week on the day itself on a Sunday", () => {
    const groups = groupAppointments(
      [booking("monday", "2027-01-18")],
      "2027-01-17"
    );
    expect(groups.later).toHaveLength(1);
  });
});

describe("Texte zum Termin", () => {
  it("never shows a code", () => {
    const text = (data: unknown) => bookingProblem({ data }, "Fehlgeschlagen.");
    expect(text({ error: "SLOT_TAKEN" })).toContain("gerade vergeben");
    expect(
      text({ error: "EQUIPMENT_TAKEN", message: "Kran ist schon vergeben." })
    ).toBe("Kran ist schon vergeben.");
    expect(text({ error: "Bitte kurz schreiben." })).toBe(
      "Bitte kurz schreiben."
    );
    expect(text({ error: "SOMETHING_NEW" })).toBe("Fehlgeschlagen.");
    expect(bookingProblem(undefined, "Fehlgeschlagen.")).toBe(
      "Fehlgeschlagen."
    );
  });

  it("says that the size is missing instead of 0 kWp", () => {
    expect(powerLabel(9.5)).toBe("9,5 kWp");
    expect(powerLabel(0)).toBe("Leistung fehlt");
    expect(powerLabel(undefined)).toBe("Leistung fehlt");
  });

  it("puts what is still open in front of the name", () => {
    const booking = {
      status: "reserved" as const,
      reservedUntil: "2027-01-18",
      teamResponses: [{ teamId: "a", status: "pending" as const }],
    };
    expect(eventPrefix(booking, "a", { isOffice: false })).toBe(
      "Reserviert bis 18.01.2027 · Bitte bestätigen · "
    );
    expect(eventPrefix(booking, "b", { isOffice: true })).toBe(
      "Reserviert bis 18.01.2027 · "
    );
    expect(eventPrefix({ status: "confirmed" }, "a", { isOffice: true })).toBe(
      ""
    );
  });
});
