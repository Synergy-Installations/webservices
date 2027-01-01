import { describe, expect, it } from "vitest";
import {
  newsFrom,
  type NewsFacts,
  type ProgressFacts,
  progressLines,
} from "../customerProgress";

const facts = (more: Partial<ProgressFacts> = {}): ProgressFacts => ({
  steps: [
    { id: "a", phase: 0, services: [] },
    { id: "b", phase: 1, services: [] },
    { id: "own", phase: null, services: [] },
    { id: "c", phase: 2, services: ["pv"] },
    { id: "d", phase: 3, services: [] },
    { id: "e", phase: 4, services: [] },
  ],
  currentStepId: "b",
  isDone: false,
  services: [],
  createdDay: "2027-01-01",
  moves: [{ day: "2027-01-05", stepId: "b" }],
  montageDay: null,
  ...more,
});
const line = (more?: Partial<ProgressFacts>) =>
  progressLines(facts(more))[0].stages.map(({ state, day }) => [state, day]);

describe("how far a project is", () => {
  it("has the day each part was over, or began", () => {
    expect(line()).toEqual([
      ["done", "2027-01-05"],
      ["now", "2027-01-05"],
      ["next", null],
      ["next", null],
      ["next", null],
    ]);
  });

  it("knows the day of the Montage before", () => {
    expect(line({ montageDay: "2027-03-01" })[3]).toEqual([
      "next",
      "2027-03-01",
    ]);
  });

  it("counts a step of its own to the part before it", () => {
    expect(
      line({
        currentStepId: "own",
        moves: [
          { day: "2027-01-05", stepId: "b" },
          { day: "2027-01-08", stepId: "own" },
        ],
      })[1]
    ).toEqual(["now", "2027-01-05"]);
  });

  it("believes the last time if somebody clicked back and forth", () => {
    expect(
      line({
        currentStepId: "c",
        moves: [
          { day: "2027-01-05", stepId: "c" },
          { day: "2027-01-06", stepId: "a" },
          { day: "2027-01-09", stepId: "b" },
          { day: "2027-01-12", stepId: "c" },
        ],
      }).slice(0, 3)
    ).toEqual([
      ["done", "2027-01-09"],
      ["done", "2027-01-12"],
      ["now", "2027-01-12"],
    ]);
  });

  it("is all done in the end, and nothing is before the first step", () => {
    expect(line({ isDone: true }).every(([state]) => state === "done")).toBe(
      true
    );
    expect(line({ currentStepId: null, moves: [] })[0]).toEqual([
      "now",
      "2027-01-01",
    ]);
  });

  it("has a line for each of several services", () => {
    const services = [
      { key: "pv", name: "Photovoltaik" },
      { key: "wp", name: "Wärmepumpe" },
    ];
    const lines = progressLines(facts({ services }));
    expect(lines.map(({ service }) => service)).toEqual([
      "Photovoltaik",
      "Wärmepumpe",
    ]);
    expect(progressLines(facts({ services: services.slice(0, 1) }))).toEqual([
      { service: "", stages: progressLines(facts())[0].stages },
    ]);
  });
});

describe("what happened lately", () => {
  const news: NewsFacts = {
    createdAt: "2027-01-01T08:00:00Z",
    phases: [{ at: "2027-01-05T08:00:00Z", phase: 1 }],
    offers: [
      {
        number: "A-2027-1",
        sentAt: "2027-01-06T08:00:00Z",
        answer: { accepted: true, at: "2027-01-07T08:00:00Z" },
      },
    ],
    appointment: {
      createdAt: "2027-01-08T08:00:00Z",
      from: "2027-03-01",
      isReserved: false,
    },
    files: [
      { at: "2027-01-09T08:00:00Z", folderId: "f", folder: "Pläne" },
      { at: "2027-01-09T09:00:00Z", folderId: "f", folder: "Pläne" },
    ],
    requests: [
      {
        title: "Foto",
        answeredAt: "2027-01-10T08:00:00Z",
        acceptedAt: "2027-01-11T08:00:00Z",
      },
    ],
  };

  it("is told the newest first, files of a day once", () => {
    const list = newsFrom(news);
    expect(list.map(({ day }) => day)).toEqual([
      "2027-01-11",
      "2027-01-10",
      "2027-01-09",
      "2027-01-08",
      "2027-01-07",
      "2027-01-06",
      "2027-01-05",
      "2027-01-01",
    ]);
    expect(list[2]).toMatchObject({ path: "vaults/f/assets" });
  });

  it("does not know an offer that was never sent", () => {
    const list = newsFrom({
      ...news,
      offers: [{ number: null, sentAt: null, answer: null }],
    });
    expect(list.some(({ text }) => text.startsWith("Das Angebot"))).toBe(false);
  });
});
