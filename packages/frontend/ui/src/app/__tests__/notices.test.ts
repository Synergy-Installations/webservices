import { describe, expect, it } from "vitest";
import { messageNotice, risenIn, totalOf } from "../notices";

const of = (chats: number, steps = 0) => ({ chats, steps });

describe("new messages on a computer", () => {
  it("count over all projects", () => {
    expect(totalOf({})).toBe(0);
    expect(totalOf({ a: of(2, 1), b: of(0, 4) })).toBe(7);
  });

  it("are only those that came since", () => {
    expect(
      risenIn(
        { a: of(1), b: of(2), c: of(1) },
        { a: of(1), b: of(1), c: of(1, 1), d: of(1) }
      )
    ).toEqual(["c", "d"]);
    expect(messageNotice({ a: of(3) }, { a: of(1) })).toBeNull();
    expect(messageNotice({ a: of(3) }, {})).toBeNull();
  });

  it("lead to the project, or to the overview if there are several", () => {
    expect(messageNotice({}, { a1: of(1) })).toEqual({
      title: "Neue Nachricht",
      body: "Neue Nachricht in einem Projekt",
      link: "/at-AT/dashboard/submits/a1",
    });
    expect(messageNotice({}, { a1: of(1), b2: of(0, 2) })).toEqual({
      title: "Neue Nachrichten",
      body: "Neue Nachrichten in 2 Projekten",
      link: "/at-AT/dashboard",
    });
  });
});
