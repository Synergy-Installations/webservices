import { describe, expect, it } from "vitest";
import { editOf, isChanged } from "../paperEdit";

const paper = {
  values: { goal: "Dach belegen" },
  photos: [
    {
      file: { name: "dach.jpg", filePath: "/a/dach.jpg" },
      caption: "Südseite",
      section: "photos",
    },
  ],
  questions: ["Dachtyp prüfen"],
} as unknown as Parameters<typeof editOf>[0];

describe("editOf and isChanged", () => {
  it("starts unchanged, also when a field was never filled", () => {
    const before = editOf(paper);
    expect(isChanged(before, editOf(paper))).toBe(false);
    expect(
      isChanged(before, { ...before, values: { ...before.values, tools: "" } })
    ).toBe(false);
  });

  it("notices texts, captions and answered questions", () => {
    const before = editOf(paper);
    expect(isChanged(before, { ...before, values: { goal: "Neu" } })).toBe(
      true
    );
    expect(isChanged(before, { ...before, values: {} })).toBe(true);
    expect(
      isChanged(before, {
        ...before,
        photos: [{ ...before.photos[0], caption: "Nordseite" }],
      })
    ).toBe(true);
    expect(isChanged(before, { ...before, questions: [] })).toBe(true);
  });
});
