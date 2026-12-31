import { describe, expect, it } from "vitest";
import { readDefinition } from "../definition";
import {
  nobodyPasses,
  pagesInCircles,
  reachablePages,
  shownPages,
} from "../flow";

const yes = (question: string) => ({ question, op: "is", value: true });
const form = (pages: unknown[]) => readDefinition({ pages });
const page = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  title: key,
  questions: [{ kind: "yesNo", key: `${key}-q`, title: key }],
  ...extra,
});
const keys = (pages: ReturnType<typeof shownPages>) =>
  pages.map((shown) => shown.page.key);

describe("shownPages", () => {
  const branching = form([
    page("a", { jumps: [{ if: yes("a-q"), to: "c" }] }),
    page("b"),
    page("c", { jumps: [{ if: null, to: "end" }] }),
    page("d"),
  ]);

  it("follows the first jump that applies, else the next page", () => {
    expect(keys(shownPages(branching, {}))).toEqual(["a", "b", "c"]);
    expect(keys(shownPages(branching, { "a-q": true }))).toEqual(["a", "c"]);
  });

  it("forgets answers of pages somebody no longer sees", () => {
    const definition = form([
      page("a", { jumps: [{ if: yes("a-q"), to: "c" }] }),
      page("b"),
      {
        key: "c",
        questions: [
          { kind: "text", key: "always", title: "x" },
          { kind: "text", key: "maybe", title: "y", showIf: yes("b-q") },
        ],
      },
    ]);
    const last = (answers: Record<string, boolean>) =>
      shownPages(definition, answers)
        .slice(-1)[0]
        .questions.map((question) => question.key);
    expect(last({ "b-q": true })).toEqual(["always", "maybe"]);
    expect(last({ "a-q": true, "b-q": true })).toEqual(["always"]);
  });

  it("passes over pages without a visible question", () => {
    const definition = form([
      page("a"),
      {
        key: "b",
        title: "B",
        questions: [{ kind: "text", key: "x", title: "x", showIf: yes("a-q") }],
      },
      page("c"),
    ]);
    expect(keys(shownPages(definition, {}))).toEqual(["a", "c"]);
  });

  it("stops in a circle", () => {
    const definition = form([
      page("a"),
      page("b", { jumps: [{ if: null, to: "a" }] }),
    ]);
    expect(keys(shownPages(definition, {}))).toEqual(["a", "b"]);
  });
});

describe("the graph of pages", () => {
  const { pages } = form([
    page("a", { jumps: [{ if: yes("a-q"), to: "c" }] }),
    page("b", { jumps: [{ if: null, to: "d" }] }),
    page("c", {
      jumps: [
        { if: yes("c-q"), to: "a" },
        { if: null, to: "end" },
      ],
    }),
    page("d"),
  ]);

  it("finds pages nobody gets to", () => {
    const reached = reachablePages(
      form([
        page("a", { jumps: [{ if: null, to: "c" }] }),
        page("b"),
        page("c"),
      ]).pages
    );
    expect(reached.has("b")).toBe(false);
    expect(reached.has("end")).toBe(true);
  });

  it("finds circles", () => {
    expect(pagesInCircles(pages)).toEqual(["a", "c"]);
  });

  it("knows whether a page lies on every way", () => {
    expect(nobodyPasses(pages, new Set(["a"]))).toBe(true);
    expect(nobodyPasses(pages, new Set(["b"]))).toBe(false);
    expect(nobodyPasses(pages, new Set(["c", "d"]))).toBe(true);
  });
});
