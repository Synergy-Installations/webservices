import { describe, expect, it } from "vitest";
import {
  changedInputs,
  inputsOf,
  newField,
  optionLines,
  withOptionLines,
} from "../fields/fieldDraft";

const field = {
  ...newField("project", "choice"),
  options: [
    { id: "a", label: "Ziegel", isRetired: false },
    { id: "b", label: "Blech", isRetired: false },
  ],
};
const change = (text: string) => withOptionLines(field, text);

describe("the options as lines", () => {
  it("a new line gets an id, the others keep theirs", () => {
    const options = change("Blech\nGründach\nZiegel");
    expect(options.map(({ label }) => label)).toEqual([
      "Blech",
      "Gründach",
      "Ziegel",
    ]);
    expect(options[0].id).toBe("b");
    expect(options[2].id).toBe("a");
    expect(options[1].id).toMatch(/^wahl-/);
  });

  it("a reworded line stays the same choice", () => {
    expect(change("Tonziegel\nBlech")[0]).toEqual({
      id: "a",
      label: "Tonziegel",
      isRetired: false,
    });
  });

  it("a line taken away still names what was chosen, and comes back", () => {
    const options = change("Blech");
    expect(options).toContainEqual({
      id: "a",
      label: "Ziegel",
      isRetired: true,
    });
    expect(optionLines({ ...field, options })).toBe("Blech");
    expect(
      withOptionLines({ ...field, options }, "Blech\nZiegel")
    ).toContainEqual({ id: "a", label: "Ziegel", isRetired: false });
  });
});

describe("what is sent", () => {
  it("only what is different, numbers as they are typed", () => {
    const number = { ...newField("project", "number"), id: "n" };
    const before = inputsOf([number, field], { n: 12.5 });
    expect(before).toEqual({ n: "12,5", [field.id]: null });
    expect(changedInputs(before, { ...before, n: "13" })).toEqual({ n: "13" });
    expect(changedInputs(before, { ...before })).toEqual({});
  });
});
