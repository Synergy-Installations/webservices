import { describe, expect, it } from "vitest";
import {
  type Availability,
  dayState,
  daysBetween,
  parseAvailability,
  weekdayOf,
} from "../availability";
import {
  assignmentLabel,
  hasOpenQuestion,
  parseAssignment,
  parseNote,
} from "../guestRules";
import { proofName, proofType } from "../proofFile";
import {
  missingSentence,
  parseQualification,
  toRemind,
  validityOf,
  validityOfKind,
} from "../qualifications";

const JOB = {
  emailAddress: "Firma@Example.com",
  scope: "  Montage   am Dach ",
  from: "2027-03-01",
  to: "2027-03-05",
  level: "work",
};

describe("an offer", () => {
  it("is cleaned up", () => {
    expect(parseAssignment(JOB)).toEqual({
      value: {
        guestCompanyId: null,
        emailAddress: "firma@example.com",
        scope: "Montage am Dach",
        from: "2027-03-01",
        to: "2027-03-05",
        level: "work",
        stepIds: [],
        vaultIds: [],
        requirements: [],
        amountCents: null,
      },
    });
  });

  it("says what is wrong", () => {
    const parsed = parseAssignment({
      ...JOB,
      emailAddress: "x",
      scope: "",
      to: "2027-02-01",
      level: "assignRights",
      amountCents: 1.5,
    });
    expect("errors" in parsed && Object.keys(parsed.errors).sort()).toEqual([
      "amountCents",
      "emailAddress",
      "level",
      "scope",
      "to",
    ]);
    expect("errors" in parseAssignment(null)).toBe(true);
    expect("errors" in parseAssignment({ ...JOB, level: "toString" })).toBe(
      true
    );
  });

  it("shows a question to the side that has to answer", () => {
    const notes = [{ side: "guest" as const }];
    expect(hasOpenQuestion("offered", notes)).toBe(true);
    expect(hasOpenQuestion("accepted", notes)).toBe(false);
    expect(hasOpenQuestion("offered", [...notes, { side: "owner" }])).toBe(
      false
    );
    expect(assignmentLabel({ state: "offered", notes }, "owner").text).toBe(
      "Rückfrage"
    );
    expect(parseNote("  ")).toHaveProperty("error");
  });
});

describe("availability", () => {
  const value: Availability = {
    week: [3, 3, 3, 3, 3, 0, 0],
    exceptions: [{ from: "2027-03-08", to: "2027-03-09", crews: 1 }],
    isShared: true,
  };

  it("counts what is there against what is taken", () => {
    const busy = [{ from: "2027-03-01", to: "2027-03-08", people: 2 }];
    expect(dayState(value, [], "2027-03-01")).toBe("free");
    expect(dayState(value, busy, "2027-03-01")).toBe("partly");
    expect(dayState(value, [...busy, ...busy], "2027-03-01")).toBe("full");
    expect(dayState(value, busy, "2027-03-08")).toBe("full");
    // Weekend: nobody is there.
    expect(dayState(value, [], "2027-03-06")).toBe("full");
    // A job without people yet still takes somebody.
    expect(dayState(value, [{ ...busy[0], people: 0 }], "2027-03-01")).toBe(
      "partly"
    );
  });

  it("knows the days, also over the change of the clock", () => {
    expect(weekdayOf("2027-03-01")).toBe(0);
    expect(daysBetween("2027-03-27", "2027-03-29")).toEqual([
      "2027-03-27",
      "2027-03-28",
      "2027-03-29",
    ]);
  });

  it("refuses numbers and days that are none", () => {
    expect(parseAvailability(value)).toEqual({ value });
    expect(parseAvailability({ ...value, week: [1] })).toHaveProperty(
      "errors.week"
    );
    expect(
      parseAvailability({
        ...value,
        exceptions: [{ from: "2027-03-09", to: "2027-03-08", crews: 1 }],
      })
    ).toHaveProperty("errors.exceptions");
  });
});

describe("qualifications", () => {
  const today = "2027-03-01";

  it("run out", () => {
    expect(validityOf({ validUntil: null }, today, 30)).toBe("ok");
    expect(validityOf({ validUntil: "2027-02-28" }, today, 30)).toBe("expired");
    expect(validityOf({ validUntil: today }, today, 30)).toBe("soon");
    expect(validityOf({ validUntil: "2027-04-01" }, today, 30)).toBe("ok");
  });

  it("count by the best one of a kind", () => {
    const list = [
      { kind: "insurance" as const, validUntil: "2026-01-01" },
      { kind: "insurance" as const, validUntil: "2028-01-01" },
      { kind: "course" as const, validUntil: "2026-01-01" },
    ];
    expect(validityOfKind(list, "insurance", today, 30)).toBe("ok");
    expect(validityOfKind(list, "licence", today, 30)).toBe("missing");
    expect(missingSentence(["insurance"], list, today)).toBeNull();
    expect(missingSentence(["course", "licence"], list, today)).toContain(
      "Kurs oder Schein, Befugnis"
    );
  });

  it("are reminded of once for each date", () => {
    const list = [
      { validUntil: "2027-03-20", remindedFor: null },
      { validUntil: "2027-03-20", remindedFor: "2027-03-20" },
      { validUntil: "2027-03-20", remindedFor: "2026-03-20" },
      { validUntil: "2027-09-20", remindedFor: null },
      { validUntil: null, remindedFor: null },
    ];
    expect(toRemind(list, today, 30)).toEqual([list[0], list[2]]);
  });

  it("have a kind, a name and a real day", () => {
    expect(
      parseQualification({ kind: "x", name: " ", validUntil: "2027-02-30" })
    ).toHaveProperty("errors", {
      kind: expect.any(String),
      name: expect.any(String),
      validUntil: expect.any(String),
    });
  });

  it("take a PDF or a photo, whatever it is called", () => {
    expect(proofType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(proofType(Buffer.from("<html>"))).toBeNull();
    expect(proofName('a"b/..\\c\r\n.pdf')).toBe("a b .. c .pdf");
    expect(proofName("")).toBe("Nachweis");
  });
});
