import { describe, expect, it } from "vitest";
import { isUndecided, readDecision } from "../../assistant/proposals";
import { SAVED_ANSWERS, savedEvents, type SavedAnswerKey } from "../answers";
import { chapterCard, chapterOf } from "../chapterCard";
import { TOUR_CHAPTERS } from "../chapters";
import {
  parseTourSetup,
  readTourSetup,
  tourSetupChanges,
  WELCOME_MAX,
} from "../setup";

describe("what a company sets up", () => {
  it("keeps a word of welcome and chapters there are", () => {
    expect(readTourSetup(undefined)).toEqual({ welcome: "", hidden: [] });
    expect(
      parseTourSetup({
        welcome: "  Schön, dass Sie da sind!\r\nIhr Büro ",
        hidden: ["limits", "offers", "offers", "nothing", "again"],
      })
    ).toEqual({
      value: {
        welcome: "Schön, dass Sie da sind!\nIhr Büro",
        // In our order; where to find it again cannot be hidden.
        hidden: ["offers", "limits"],
      },
    });
  });

  it("refuses a speech", () => {
    const answer = parseTourSetup({ welcome: "a".repeat(WELCOME_MAX + 1) });
    expect(answer).toHaveProperty("errors.welcome");
  });

  it("says in the log what is different", () => {
    const before = readTourSetup({ hidden: ["offers"] });
    const after = readTourSetup({ welcome: "Hallo", hidden: ["limits"] });
    expect(tourSetupChanges(before, before)).toEqual([]);
    expect(tourSetupChanges(before, after)).toEqual([
      { key: "Begrüßung im Rundgang", before: "", after: "Hallo" },
      {
        key: "Kapitel im Rundgang: Angebote",
        before: "Ausgeblendet",
        after: "Zu sehen",
      },
      {
        key: "Kapitel im Rundgang: Was er nicht tut",
        before: "Zu sehen",
        after: "Ausgeblendet",
      },
    ]);
  });
});

describe("the stored answers", () => {
  const keys = Object.keys(SAVED_ANSWERS) as SavedAnswerKey[];

  it("look like an answer of Claude", () => {
    for (const key of keys) {
      const events = savedEvents(key, "v1");
      const types = events.map(({ type }) => type);
      expect(types.slice(0, 2)).toEqual(["status", "text"]);
      expect(types[types.length - 1]).toBe("done");
    }
  });

  it("have cards to decide that lead nowhere", () => {
    const cards = keys.flatMap((key) =>
      savedEvents(key, "v1").flatMap((event) =>
        event.type === "proposal" ? [event.proposal] : []
      )
    );
    expect(cards.length).toBeGreaterThan(8);
    for (const card of cards) {
      expect(isUndecided(card)).toBe(true);
      expect(card.action.path).toBe(
        "/api/dashboard/submits/000000000000000000000000/practice"
      );
    }
  });

  it("are each used, and carry no address, number or price", () => {
    const used = new Set(
      TOUR_CHAPTERS.flatMap(({ steps }) =>
        steps.flatMap(({ goal }) => (goal.by === "ask" ? [goal.answer] : []))
      )
    );
    expect(keys.filter((key) => !used.has(key))).toEqual([]);
    expect(JSON.stringify(SAVED_ANSWERS)).not.toMatch(/@|€|EUR|\+43|\d{5}/);
  });
});

describe("cards", () => {
  it("nobody can say from outside that one was only practised", () => {
    expect(readDecision({ id: "a", to: "practised" })).toBeNull();
  });

  it("„Kapitel starten“ knows only chapters there are", () => {
    const [first] = TOUR_CHAPTERS;
    expect(chapterOf(chapterCard(first))).toBe(first);
    expect(
      chapterOf({ kind: "tourChapter", data: { chapter: "nothing" } })
    ).toBeUndefined();
    expect(
      chapterOf({ kind: "other", data: { chapter: first.key } })
    ).toBeUndefined();
  });
});
