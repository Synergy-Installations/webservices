import { describe, expect, it } from "vitest";
import { EMPTY_SCOPE } from "../../templates/scope";
import {
  buildSteps,
  type StepCondition,
  valueSourcesOf,
} from "../../templates/templateDefinition";
import { parseTemplate } from "../../templates/templateList";
import { templateStepsForNewSubmit } from "../../templates/templateMatching";
import { readValueCondition } from "../valueConditions";

const flat = {
  from: "field",
  key: "dach",
  op: "is",
  value: "flach",
  words: "„Dach“ ist Flachdach",
} as const;
const wallbox = {
  from: "answer",
  key: "wallbox",
  op: "is",
  value: true,
  words: "„Wallbox“ ist Ja",
} as const;

const template = (when: unknown, taskWhen: unknown = null) => ({
  name: "Ablauf",
  description: "",
  steps: [
    { title: "Anfrage", tasks: [{ title: "Lesen" }] },
    { title: "Kran", when, tasks: [{ title: "Bestellen", when: taskWhen }] },
  ],
});
const parsed = (when: unknown, taskWhen?: unknown) => {
  const answer = parseTemplate(template(when, taskWhen));
  if ("error" in answer) throw new Error(answer.error);
  return answer.value;
};

describe("a Vorlage that asks about own fields and answers", () => {
  it("proposes the step only where the value fits", () => {
    const value = parsed(flat);
    const crane = (dach?: string) =>
      buildSteps(value, { ...EMPTY_SCOPE, values: { field: { dach } } })[1];
    expect(crane("flach").proposed).toBe(true);
    expect(crane("steil")).toMatchObject({
      proposed: false,
      hint: "Vorgeschlagen, wenn gilt: „Dach“ ist Flachdach.",
    });
    expect(crane().proposed).toBe(false);
    // Nobody asked for the values: as if nothing was filled in.
    expect(buildSteps(value, EMPTY_SCOPE)[1].proposed).toBe(false);
  });

  it("a task too, and answers next to fields", () => {
    const value = parsed(null, wallbox);
    const tasks = (answer: Record<string, unknown>) =>
      buildSteps(value, { ...EMPTY_SCOPE, values: { answer } })[1].tasks;
    expect(tasks({ wallbox: true })).toEqual(["Bestellen"]);
    expect(tasks({ wallbox: false })).toEqual([]);
    expect(Array.from(valueSourcesOf(value))).toEqual(["answer"]);
    expect(Array.from(valueSourcesOf(parsed("complete")))).toEqual([]);
  });

  it("new Anfragen get what their answers say", () => {
    const steps = (values: object) =>
      templateStepsForNewSubmit({ data: {} }, parsed(wallbox), values).map(
        ({ title }) => title
      );
    expect(steps({ answer: { wallbox: true } })).toEqual(["Anfrage", "Kran"]);
    expect(steps({})).toEqual(["Anfrage"]);
  });

  it("an unfinished condition is not saved as „always“", () => {
    expect(parseTemplate(template({ ...flat, value: null }))).toEqual({
      error: "„Kran“: Bitte bei der Bedingung Feld und Wert wählen.",
    });
    expect(parseTemplate(template(null, { ...flat, key: "" }))).toHaveProperty(
      "error"
    );
    // Without a value to compare with nothing is missing.
    const empty: StepCondition | null | undefined = parsed({
      ...flat,
      op: "empty",
      value: null,
    }).steps[1].when;
    expect(empty).toMatchObject({ op: "empty", value: null });
  });

  it.each([[null], ["text"], [{}], [{ ...flat, from: "submit" }]])(
    "%j is no condition",
    (value) => {
      expect(readValueCondition(value)).toBeNull();
    }
  );
});
