import { describe, expect, it } from "vitest";
import {
  askedView,
  mayHandOver,
  maySee,
  officeView,
  visibleRequests,
} from "../requestView";
import { asked } from "./fixtures";

const TODAY = "2027-01-12";
const karl = { role: "customer", dbUserId: "karl" } as const;
const mario = { role: "crew", dbUserId: "mario" } as const;
const office = { role: "office", dbUserId: "otto" } as const;

const answered = asked({
  state: "answered",
  to: "crew",
  answer: {
    text: "",
    files: [{ name: "a.jpg", filePath: "/a.jpg" }],
    at: new Date(),
    byUserId: "mario",
  },
  drafts: [
    { name: "b.jpg", filePath: "/b.jpg", byUserId: "mario" },
    { name: "c.jpg", filePath: "/c.jpg", byUserId: "anna" },
  ],
  history: [
    {
      what: "reminded",
      at: new Date(),
      byUserId: "otto",
      text: "",
      files: 0,
    },
  ],
});

describe("who sees a request", () => {
  it("is only who was asked, and the office", () => {
    expect(maySee(asked(), karl)).toBe(true);
    expect(maySee(asked(), mario)).toBe(false);
    expect(maySee(asked({ to: "crew" }), karl)).toBe(false);
    const own = asked({ to: "person", toUserId: "karl" });
    expect([karl, mario, office].map((who) => maySee(own, who))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("loses what was withdrawn, except in the office", () => {
    const gone = [asked({ state: "withdrawn" })];
    expect(visibleRequests(gone, karl)).toEqual([]);
    expect(visibleRequests(gone, office)).toHaveLength(1);
  });
});

describe("what they see of it", () => {
  it("is never who asked, or what happened in between", () => {
    const view = askedView(
      asked({ history: answered.history, reminders: 2 }),
      karl,
      TODAY
    );
    for (const key of [
      "history",
      "reminders",
      "origin",
      "originKey",
      "createdByUserId",
      "toUserId",
      "vaultId",
    ]) {
      expect(view).not.toHaveProperty(key);
    }
  });

  it("is only their own file, also within a team", () => {
    const own = askedView(answered, mario, TODAY);
    expect(own.answer?.files).toHaveLength(1);
    expect(own.drafts.map(({ name }) => name)).toEqual(["b.jpg"]);
    const other = askedView(
      answered,
      { role: "crew", dbUserId: "anna" },
      TODAY
    );
    expect(other).toMatchObject({
      answer: null,
      isByOthers: true,
      mayAnswer: false,
    });
    expect(other.drafts.map(({ name }) => name)).toEqual(["c.jpg"]);
  });

  it("says why again only while it is needed again", () => {
    const reason = "Leider unscharf.";
    expect(askedView(asked({ state: "again", reason }), karl, TODAY).reason) //
      .toBe(reason);
    expect(
      askedView(asked({ state: "answered", reason }), karl, TODAY).reason
    ).toBe("");
  });

  it("is everything in the office, which does not answer itself", () => {
    const view = officeView(answered, office, TODAY, (id) => `Name ${id}`);
    expect(view.history[0].who).toBe("Name otto");
    expect(view.answer?.files).toHaveLength(1);
    expect(view.mayAnswer).toBe(false);
  });
});

it("is replaced only by who sent it, and not once it is accepted", () => {
  expect(mayHandOver(answered, mario)).toBe(true);
  expect(mayHandOver(answered, { role: "crew", dbUserId: "anna" })).toBe(false);
  expect(mayHandOver({ ...answered, state: "accepted" }, mario)).toBe(false);
  expect(mayHandOver({ ...answered, state: "withdrawn" }, mario)).toBe(false);
  expect(mayHandOver(answered, office)).toBe(false);
});
