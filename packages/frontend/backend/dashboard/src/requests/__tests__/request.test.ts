import { describe, expect, it } from "vitest";
import {
  answerWords,
  byNeed,
  countRequests,
  isComplete,
  isLate,
  isSameAnswer,
  parseAnswer,
  parseRequests,
  proposedDeadline,
  readRequest,
  REQUEST_LIMITS,
} from "../request";
import { asked } from "./fixtures";

const TODAY = "2027-01-12";

describe("asking", () => {
  const one = (input: object) => parseRequests([input], TODAY);
  const problem = (input: object) => {
    const result = one(input);
    return "error" in result ? result.error : null;
  };

  it("keeps only what belongs to the kind", () => {
    const given = {
      title: "  Foto vom\n Zählerkasten ",
      options: ["a", "b"],
      unit: "kWh",
      days: [TODAY],
      reserves: true,
      picture: "https://example.com/x.jpg",
      toUserId: "5f5f5f5f5f5f5f5f5f5f5f5f",
    };
    expect(readRequest({ ...given, kind: "photo" })).toMatchObject({
      title: "Foto vom Zählerkasten",
      options: [],
      unit: "",
      days: [],
      reserves: false,
      picture: "",
      to: "customer",
      toUserId: null,
      isRequired: true,
    });
    expect(readRequest({ ...given, kind: "choice" }).options).toEqual([
      "a",
      "b",
    ]);
    expect(readRequest({ ...given, kind: "date", to: "crew" })).toMatchObject({
      days: [TODAY],
      // Only the customer picks a day for the Montage.
      reserves: false,
    });
  });

  it("says what is missing", () => {
    expect(problem({ kind: "photo", title: " " })).toMatch(/gebraucht/);
    expect(problem({ kind: "photo", title: "Foto" })).toBeNull();
    expect(problem({ kind: "photo", title: "Foto", to: "person" })).toMatch(
      /Person/
    );
    expect(
      problem({ kind: "choice", title: "Farbe", options: ["rot", " rot "] })
    ).toMatch(/zwei/);
    expect(problem({ kind: "date", title: "Tag", days: [] })).toMatch(/Tag/);
    expect(
      problem({ kind: "date", title: "Tag", days: ["2027-01-11"] })
    ).toMatch(/vorbei/);
    expect(
      problem({ kind: "photo", title: "Foto", dueDate: "2027-01-11" })
    ).toMatch(/Frist/);
  });

  it("takes all of them or none, and not too many", () => {
    const good = { kind: "photo", title: "Foto" };
    expect(parseRequests([good, { kind: "photo" }], TODAY)).toHaveProperty(
      "error"
    );
    expect(parseRequests([], TODAY)).toHaveProperty("error");
    expect(parseRequests("x", TODAY)).toHaveProperty("error");
    expect(
      parseRequests(Array(REQUEST_LIMITS.atOnce + 1).fill(good), TODAY)
    ).toHaveProperty("error");
  });

  it("proposes a deadline, or none", () => {
    expect(proposedDeadline(TODAY, 7)).toBe("2027-01-19");
    expect(proposedDeadline(TODAY, 0)).toBeNull();
  });
});

describe("the answer", () => {
  const file = { name: "a.jpg", filePath: "/a.jpg" };
  const value = (
    request: Parameters<typeof asked>[0],
    body: unknown,
    known = [file]
  ) => {
    const result = parseAnswer(asked(request), body, known, TODAY);
    return "error" in result ? null : result.value;
  };

  it("takes only files that were uploaded for it", () => {
    expect(value({ kind: "photo" }, { files: ["/a.jpg"] })?.files).toEqual([
      file,
    ]);
    expect(value({ kind: "photo" }, { files: ["/b.jpg"] })).toBeNull();
    expect(value({ kind: "document" }, { files: [] })).toBeNull();
    expect(
      value({ kind: "photo" }, { files: ["/a.jpg", "/a.jpg"] })?.files
    ).toHaveLength(1);
  });

  it("reads numbers as people write them", () => {
    expect(value({ kind: "number" }, { text: "63,5" })?.text).toBe("63.5");
    expect(value({ kind: "number" }, { text: "viel" })).toBeNull();
    expect(answerWords({ kind: "number", unit: "A" }, "63.5")).toBe("63,5 A");
  });

  it("takes only what was there to choose", () => {
    const colour = { kind: "choice", options: ["rot", "blau"] } as const;
    expect(
      value({ ...colour, options: [...colour.options] }, { text: "rot" })?.text
    ).toBe("rot");
    expect(
      value({ ...colour, options: [...colour.options] }, { text: "grün" })
    ).toBeNull();
    const days = { kind: "date" as const, days: ["2027-01-10", "2027-01-20"] };
    expect(value(days, { text: "2027-01-20" })?.text).toBe("2027-01-20");
    // It was offered, but it is over.
    expect(value(days, { text: "2027-01-10" })).toBeNull();
    expect(value(days, { text: "2027-01-21" })).toBeNull();
  });

  it("knows a second click", () => {
    const answer = { text: "", files: [file] };
    expect(isSameAnswer(answer, { text: "", files: [{ ...file }] })).toBe(true);
    expect(isSameAnswer(answer, { text: "x", files: [file] })).toBe(false);
    expect(isSameAnswer(null, answer)).toBe(false);
  });
});

describe("how far it is", () => {
  const states = (
    ...list: [
      "open" | "answered" | "accepted" | "again" | "withdrawn",
      boolean,
    ][]
  ) => list.map(([state, isRequired]) => asked({ state, isRequired }));

  it("counts without what was withdrawn", () => {
    expect(
      countRequests(
        states(
          ["open", true],
          ["answered", true],
          ["accepted", true],
          ["again", true],
          ["withdrawn", true]
        )
      )
    ).toEqual({ all: 4, there: 2 });
  });

  it("is complete once nothing required is open", () => {
    expect(isComplete(states(["answered", true], ["open", false]))).toBe(true);
    expect(isComplete(states(["answered", true], ["open", true]))).toBe(false);
    expect(isComplete(states(["accepted", true], ["again", true]))).toBe(false);
    // Nothing was handed over at all.
    expect(isComplete(states(["open", false]))).toBe(false);
  });

  it("is late only while somebody has to do something", () => {
    const dueDate = "2027-01-11";
    expect(isLate(asked({ state: "open", dueDate }), TODAY)).toBe(true);
    expect(isLate(asked({ state: "answered", dueDate }), TODAY)).toBe(false);
    expect(isLate(asked({ state: "open", dueDate: TODAY }), TODAY)).toBe(false);
  });

  it("shows the most urgent first and what is done last", () => {
    const list = [
      asked({ _id: "done", state: "accepted", dueDate: "2027-01-01" }),
      asked({ _id: "never", dueDate: null }),
      asked({ _id: "soon", dueDate: "2027-01-13" }),
    ];
    expect(list.sort(byNeed).map(({ _id }) => _id)).toEqual([
      "soon",
      "never",
      "done",
    ]);
  });
});
