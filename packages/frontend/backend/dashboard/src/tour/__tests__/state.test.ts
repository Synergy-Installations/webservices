import { describe, expect, it } from "vitest";
import {
  changeTour,
  hasFinished,
  isDue,
  NEW_TOUR,
  newChapters,
  readTourAction,
  readTourState,
  type TourAction,
  type TourState,
} from "../state";

const CHAPTERS = [
  { key: "one", steps: ["a", "b"] },
  { key: "two", steps: ["c"] },
];
const DAY = "2027-01-04";
const go = (
  state: TourState,
  actions: readonly TourAction[],
  chapters = CHAPTERS
) =>
  actions.reduce(
    (current, action) => changeTour(current, action, chapters, DAY),
    state
  );
const next = (chapter: string, step: string): TourAction => ({
  do: "next",
  chapter,
  step,
});
const ALL = [next("one", "a"), next("one", "b"), next("two", "c")];

describe("going round", () => {
  it("goes step by step to the end", () => {
    const started = go(NEW_TOUR, [{ do: "start" }]);
    expect(started).toMatchObject({
      status: "running",
      chapter: "one",
      step: "a",
    });
    expect(go(started, ALL.slice(0, 2))).toMatchObject({
      chapter: "two",
      step: "c",
      done: ["one"],
    });
    expect(go(started, ALL)).toMatchObject({
      status: "finished",
      chapter: null,
      step: null,
      done: ["one", "two"],
      wasFinished: true,
    });
  });

  it("a second click or another device changes nothing", () => {
    const second = go(NEW_TOUR, [{ do: "start" }, next("one", "a")]);
    expect(go(second, [next("one", "a")])).toEqual(second);
    expect(go(second, [next("two", "c")])).toEqual(second);
    const paused = go(second, [{ do: "pause" }]);
    expect(go(paused, [next("one", "b")])).toEqual(paused);
  });

  it("goes on where it was put aside", () => {
    const paused = go(NEW_TOUR, [
      { do: "start" },
      next("one", "a"),
      { do: "pause" },
    ]);
    expect(paused.status).toBe("paused");
    expect(go(paused, [{ do: "resume" }])).toMatchObject({
      status: "running",
      chapter: "one",
      step: "b",
    });
  });

  it("does not hang if a function was switched off meanwhile", () => {
    const running = go(NEW_TOUR, [{ do: "start" }]);
    const rest = [CHAPTERS[1]];
    for (const action of [{ do: "resume" } as const, next("one", "a")]) {
      expect(changeTour(running, action, rest, DAY)).toMatchObject({
        status: "running",
        chapter: "two",
        step: "c",
      });
    }
    expect(changeTour(running, { do: "resume" }, [], DAY).status).toBe(
      "finished"
    );
    // The step is gone, the chapter is still there.
    const shorter = [{ key: "one", steps: ["b"] }];
    expect(changeTour(running, { do: "resume" }, shorter, DAY).step).toBe("b");
  });

  it("a single chapter goes back to what was before", () => {
    const only: TourAction[] = [
      { do: "chapter", chapter: "two" },
      next("two", "c"),
    ];
    expect(go(NEW_TOUR, only)).toMatchObject({
      status: "paused",
      done: ["two"],
      wasFinished: false,
    });
    expect(go(go(NEW_TOUR, [{ do: "skip" }]), only).status).toBe("skipped");
    expect(go(go(NEW_TOUR, [{ do: "start" }, ...ALL]), only)).toMatchObject({
      status: "finished",
      done: ["one", "two"],
    });
    expect(go(NEW_TOUR, [{ do: "chapter", chapter: "three" }])).toEqual(
      NEW_TOUR
    );
    // All of them one by one is the whole of it.
    const first = [
      { do: "chapter", chapter: "one" } as const,
      ...ALL.slice(0, 2),
    ];
    expect(go(go(NEW_TOUR, only), first).wasFinished).toBe(true);
  });

  it("without a chapter nothing begins", () => {
    expect(changeTour(NEW_TOUR, { do: "start" }, [], DAY)).toEqual(NEW_TOUR);
  });

  it("from the beginning forgets the progress, not that they are through", () => {
    const again = go(NEW_TOUR, [{ do: "start" }, ...ALL, { do: "start" }]);
    expect(again).toMatchObject({
      status: "running",
      chapter: "one",
      done: [],
      wasFinished: true,
    });
  });
});

describe("the offer", () => {
  it("comes once; „Später“ asks again on another day", () => {
    expect(isDue(NEW_TOUR, DAY)).toBe(true);
    const later = go(NEW_TOUR, [{ do: "later" }]);
    expect(isDue(later, DAY)).toBe(false);
    expect(isDue(later, "2027-01-05")).toBe(true);
    for (const actions of [
      [{ do: "skip" }],
      [{ do: "start" }],
      [{ do: "start" }, { do: "pause" }],
      [{ do: "start" }, ...ALL],
      [{ do: "chapter", chapter: "two" }, next("two", "c")],
    ] as TourAction[][]) {
      expect(isDue(go(NEW_TOUR, actions), "2027-02-01")).toBe(false);
    }
  });

  it("tells of a chapter that came later, until they say no", () => {
    const keys = ["one", "two", "three"];
    const through = go(NEW_TOUR, [{ do: "start" }, ...ALL]);
    expect(newChapters(through, ["one", "two"])).toEqual([]);
    expect(newChapters(through, keys)).toEqual(["three"]);
    const more = [...CHAPTERS, { key: "three", steps: ["d"] }];
    const no = go(through, [{ do: "skip" }], more);
    expect(no).toMatchObject({ status: "finished", wasFinished: true });
    expect(newChapters(no, keys)).toEqual([]);
    const seen = go(
      through,
      [{ do: "chapter", chapter: "three" }, next("three", "d")],
      more
    );
    expect(newChapters(seen, keys)).toEqual([]);
    // Nobody hears of it who has not been asked at all.
    expect(newChapters(NEW_TOUR, keys)).toEqual([]);
  });
});

describe("what is stored and sent", () => {
  it("is read without trusting it", () => {
    expect(readTourState(null)).toEqual(NEW_TOUR);
    expect(readTourState("x")).toEqual(NEW_TOUR);
    expect(
      readTourState({
        status: "done",
        laterOn: "gestern",
        chapter: { $ne: 1 },
        step: "a",
        done: ["one", "one", 5, "<b>"],
        known: "two",
        after: "running",
        wasFinished: "yes",
        secret: 1,
      })
    ).toEqual({ ...NEW_TOUR, done: ["one"] });
    const state = go(NEW_TOUR, [{ do: "start" }, next("one", "a")]);
    expect(readTourState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it("only knows its own actions", () => {
    expect(readTourAction({ do: "start", chapter: "one" })).toEqual({
      do: "start",
    });
    expect(readTourAction({ do: "chapter", chapter: "one" })).toEqual({
      do: "chapter",
      chapter: "one",
    });
    for (const body of [
      null,
      {},
      { do: "finish" },
      { do: "chapter" },
      { do: "chapter", chapter: "$where" },
      { do: "next", chapter: "one" },
      { do: "next", chapter: "one", step: 1 },
    ]) {
      expect(readTourAction(body)).toBeNull();
    }
  });

  it("administrators get yes or no", () => {
    expect(hasFinished(undefined)).toBe(false);
    expect(hasFinished(go(NEW_TOUR, [{ do: "start" }]))).toBe(false);
    expect(hasFinished(go(NEW_TOUR, [{ do: "start" }, ...ALL]))).toBe(true);
  });
});
