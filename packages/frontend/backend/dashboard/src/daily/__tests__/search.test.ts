import { describe, expect, it } from "vitest";
import {
  entriesOf,
  plainText,
  type ProjectContent,
  rankEntries,
  snippet,
} from "../search";

const at = new Date("2026-05-04");
const project: ProjectContent = {
  title: "Dach – Berta Müller",
  person: ["Berta Müller", "berta@example.com"],
  answers: "Dachform: Satteldach",
  at,
  steps: [
    {
      id: "s1",
      title: "Montage",
      description: { type: "doc", content: [{ text: "Gerüst stellen" }] },
      tasks: ["Foto vom Zählerkasten"],
      at,
    },
  ],
  chats: [{ id: "c1", title: "Allgemein", at }],
  messages: [
    { placeId: "c1", text: "Der Kamin ist im Weg", files: ["kamin.jpg"], at },
    { placeId: "s1", text: "Bin unterwegs", files: [], at },
  ],
  files: [],
  offers: [],
  invoices: [],
};

describe("the index of a project", () => {
  const entries = entriesOf(project);
  const words = (kind: string) =>
    entries.find((entry) => entry.kind === kind)?.words;

  it("has an entry for each place, with its own words", () => {
    expect(entries.map(({ kind }) => kind)).toEqual([
      "project",
      "step",
      "stepTasks",
      "stepChat",
      "chat",
    ]);
    expect(words("project")).toContain("satteldach");
    expect(words("step")).toEqual(["montage", "gerust", "stellen"]);
    expect(words("stepTasks")).toEqual(["foto", "vom", "zahlerkasten"]);
    expect(words("chat")).toContain("kamin");
    expect(entries[1].around).toContain("muller");
  });

  it("forgives typos only in names, not in what people wrote", () => {
    const chat = entries.find(({ kind }) => kind === "chat");
    expect(chat?.typoKeys).toContain("allgemin");
    expect(chat?.typoKeys).not.toContain("kamn");
  });

  it("reads only text out of a description", () => {
    expect(plainText({ type: "doc", attrs: { color: "red" } })).toBe("");
    expect(plainText("Einfach so")).toBe("Einfach so");
  });
});

describe("hits", () => {
  it("whole words first, then the newest", () => {
    const entry = (words: string[], day: string) => ({ words, at: day });
    expect(
      rankEntries("dach", [
        entry(["dachstuhl"], "2026-05-05"),
        entry(["dach"], "2026-01-01"),
        entry(["dach"], "2026-02-01"),
      ]).map(({ at: day }) => day)
    ).toEqual(["2026-02-01", "2026-01-01", "2026-05-05"]);
  });

  it("show the part of a message with the word", () => {
    const text = `${"Lorem ipsum ".repeat(20)}der Kamin ist im Weg ${"und so ".repeat(30)}`;
    const part = snippet("kamin", text);
    expect(part).toContain("der Kamin ist im Weg");
    expect(part.startsWith("… ")).toBe(true);
    expect(part.length).toBeLessThan(130);
    expect(snippet("kamin", "Kamin")).toBe("Kamin");
  });
});
