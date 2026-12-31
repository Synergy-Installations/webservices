import { describe, expect, it } from "vitest";
import {
  conditionApplies,
  conditionWords,
  type FormCondition,
  isUnfinished,
  readCondition,
  withoutQuestions,
} from "../conditions";

const flat = { question: "dach", op: "is", value: "flach" } as const;
const big = { question: "kwp", op: "min", value: 10 } as const;
const nested: FormCondition = {
  join: "any",
  of: [flat, { join: "all", of: [big, { ...flat, value: "ziegel" }] }],
};

describe("conditions", () => {
  it("joins with and/or, also nested", () => {
    expect(conditionApplies(null, {})).toBe(true);
    expect(conditionApplies(nested, { dach: "flach" })).toBe(true);
    expect(conditionApplies(nested, { dach: "ziegel", kwp: 9 })).toBe(false);
    expect(conditionApplies(nested, { dach: "ziegel", kwp: 10 })).toBe(true);
  });

  it("asks about one of several answers", () => {
    expect(conditionApplies(flat, { dach: ["ziegel", "flach"] })).toBe(true);
    expect(conditionApplies(flat, { dach: ["ziegel"] })).toBe(false);
  });

  it("reads what is stored and drops what it does not know", () => {
    expect(readCondition(nested)).toEqual(nested);
    expect(readCondition({ of: [] })).toBeNull();
    expect(readCondition({ question: "A.B", op: "is", value: 1 })).toBeNull();
    expect(readCondition({ question: "a", op: "filled", value: 3 })).toEqual({
      question: "a",
      op: "filled",
      value: null,
    });
  });

  it("does not nest for ever", () => {
    let deep: unknown = flat;
    for (let i = 0; i < 6; i += 1) deep = { join: "all", of: [deep] };
    expect(readCondition(deep)).toBeNull();
  });

  it("knows when a value is missing", () => {
    expect(isUnfinished({ question: "a", op: "is", value: "" })).toBe(true);
    expect(isUnfinished(nested)).toBe(false);
  });

  it("says in words what it asks", () => {
    expect(
      conditionWords(nested, {
        question: (key) => ({ dach: "Dach", kwp: "Leistung" })[key] ?? key,
        value: (_key, value) => String(value),
      })
    ).toBe(
      "„Dach“ ist flach oder („Leistung“ ist mindestens 10 und „Dach“ ist ziegel)"
    );
  });

  it("goes on without a question that was deleted", () => {
    expect(withoutQuestions(nested, (key) => key === "kwp")).toEqual({
      join: "any",
      of: [flat, { join: "all", of: [{ ...flat, value: "ziegel" }] }],
    });
    expect(withoutQuestions(flat, () => true)).toBeNull();
  });
});
