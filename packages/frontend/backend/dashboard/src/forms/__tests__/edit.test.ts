import { describe, expect, it } from "vitest";
import { firstTest, testsFor, testWords, valueName } from "../conditionChoices";
import {
  emptyQuestion,
  findQuestion,
  FORM_LIMITS,
  type QuestionnaireDefinition,
  questionsOf,
  readDefinition,
} from "../definition";
import {
  addPage,
  addQuestion,
  assignCoreField,
  changeQuestion,
  copyPage,
  copyQuestion,
  mayAddQuestion,
  movePage,
  moveQuestion,
  moveQuestionTo,
  removePage,
  removeQuestion,
} from "../edit";
import { starterDefinition } from "../starters";

const start = (): QuestionnaireDefinition =>
  readDefinition({
    title: "Anfrage",
    pages: [
      {
        key: "eins",
        title: "Eins",
        questions: [
          {
            kind: "choice",
            key: "dach",
            title: "Dach",
            options: [
              { key: "flach", label: "Flachdach" },
              { key: "steil", label: "Steildach" },
            ],
          },
          {
            kind: "number",
            key: "neigung",
            title: "Neigung",
            unit: "Grad",
            showIf: { question: "dach", op: "is", value: "steil" },
          },
        ],
        jumps: [
          { if: { question: "dach", op: "is", value: "flach" }, to: "drei" },
        ],
      },
      { key: "zwei", title: "Zwei", questions: [] },
      {
        key: "drei",
        title: "Drei",
        questions: [{ kind: "contact", key: "kontakt", title: "Kontakt" }],
      },
    ],
  });

const order = (definition: QuestionnaireDefinition) =>
  definition.pages.map(({ key, questions }) => [
    key,
    ...questions.map((question) => question.key),
  ]);

describe("moving", () => {
  it("changes places on the page and goes on to the next one", () => {
    const first = moveQuestion(start(), "dach", 1);
    expect(order(first)[0]).toEqual(["eins", "neigung", "dach"]);
    const second = moveQuestion(first, "dach", 1);
    expect(order(second)).toEqual([
      ["eins", "neigung"],
      ["zwei", "dach"],
      ["drei", "kontakt"],
    ]);
    expect(order(moveQuestion(second, "dach", -1))[0]).toEqual([
      "eins",
      "neigung",
      "dach",
    ]);
  });

  it("stops at both ends", () => {
    const definition = start();
    expect(moveQuestion(definition, "dach", -1)).toBe(definition);
    expect(moveQuestion(definition, "kontakt", 1)).toBe(definition);
    expect(movePage(definition, "eins", -1)).toBe(definition);
    expect(movePage(definition, "drei", 1)).toBe(definition);
  });

  it("puts a question on any page", () => {
    expect(order(moveQuestionTo(start(), "dach", "drei"))[2]).toEqual([
      "drei",
      "kontakt",
      "dach",
    ]);
  });

  it("moves whole pages", () => {
    expect(order(movePage(start(), "drei", -1)).map(([key]) => key)).toEqual([
      "eins",
      "drei",
      "zwei",
    ]);
  });
});

describe("copying", () => {
  it("gives a copy a key of its own and no core field", () => {
    const definition = changeQuestion(start(), "neigung", {
      coreField: "tilt",
    });
    const copy = copyQuestion(definition, "neigung")!;
    expect(order(copy.definition)[0]).toEqual([
      "eins",
      "dach",
      "neigung",
      copy.key,
    ]);
    const { question } = findQuestion(copy.definition, copy.key)!;
    expect(question.coreField).toBe("");
    expect(question.showIf).toEqual({
      question: "dach",
      op: "is",
      value: "steil",
    });
  });

  it("has only one contact", () => {
    expect(copyQuestion(start(), "kontakt")).toBeNull();
    expect(mayAddQuestion(start(), "contact")).toBe(false);
    expect(mayAddQuestion(start(), "text")).toBe(true);
  });

  it("copies a page with conditions that ask its own questions", () => {
    const { definition, key } = copyPage(start(), "eins")!;
    const copy = definition.pages[1];
    expect(copy.key).toBe(key);
    expect(copy.title).toBe("Eins (Kopie)");
    const [roof, tilt] = copy.questions;
    expect(roof.key).not.toBe("dach");
    expect(tilt.showIf).toMatchObject({ question: roof.key, value: "steil" });
    expect(copy.jumps[0].if).toMatchObject({ question: roof.key });
    // Everything has its own key, also after it was stored.
    expect(readDefinition(definition)).toEqual(definition);
  });
});

describe("deleting", () => {
  it("leaves no condition that asks a deleted question", () => {
    const definition = removeQuestion(start(), "dach");
    expect(order(definition)[0]).toEqual(["eins", "neigung"]);
    expect(findQuestion(definition, "neigung")!.question.showIf).toBeNull();
    expect(definition.pages[0].jumps).toEqual([]);
  });

  it("leaves no way to a deleted page and keeps the last one", () => {
    const definition = removePage(start(), "drei");
    expect(definition.pages[0].jumps).toEqual([]);
    const one = removePage(definition, "zwei");
    expect(removePage(one, "eins")).toBe(one);
  });
});

describe("adding", () => {
  it("starts a choice with two answers", () => {
    const { definition, key } = addQuestion(start(), "eins", "cards", "dach");
    expect(order(definition)[0]).toEqual(["eins", "dach", key, "neigung"]);
    const { question } = findQuestion(definition, key)!;
    expect(question.options.map(({ label }) => label)).toEqual([
      "Antwort 1",
      "Antwort 2",
    ]);
    expect(readDefinition(definition)).toEqual(definition);
  });

  it("takes the address for the building site only once", () => {
    const first = addQuestion(start(), "zwei", "address");
    const second = addQuestion(first.definition, "zwei", "address");
    expect(findQuestion(second.definition, first.key)!.question.coreField).toBe(
      "address"
    );
    expect(
      findQuestion(second.definition, second.key)!.question.coreField
    ).toBe("");
  });

  it("puts a new page behind the open one", () => {
    const { definition, key } = addPage(start(), "eins");
    expect(definition.pages.map((page) => page.key)).toEqual([
      "eins",
      key,
      "zwei",
      "drei",
    ]);
  });

  it("stops at the limit", () => {
    let definition = start();
    while (questionsOf(definition).length < FORM_LIMITS.questions) {
      definition = addQuestion(definition, "zwei", "text").definition;
    }
    expect(mayAddQuestion(definition)).toBe(false);
    expect(copyQuestion(definition, "dach")).toBeNull();
    expect(copyPage(definition, "eins")!.definition.pages[1].questions).toEqual(
      []
    );
  });
});

describe("core fields", () => {
  it("forgets what an option stood for elsewhere", () => {
    const pv = starterDefinition("pv");
    const roof = questionsOf(pv).find(({ coreField }) => coreField === "roof")!;
    expect(roof.options.some(({ means }) => means)).toBe(true);
    expect(
      assignCoreField(roof, "").options!.every(({ means }) => !means)
    ).toBe(true);
    expect(assignCoreField(roof, "roof").options).toEqual(roof.options);
  });
});

describe("conditions in words", () => {
  const roof = findQuestion(start(), "dach")!.question;
  const tilt = findQuestion(start(), "neigung")!.question;

  it("starts with the first thing one can ask", () => {
    expect(firstTest(roof)).toEqual({ op: "is", value: null });
    expect(firstTest(tilt)).toEqual({ op: "min", value: null });
    expect(testsFor(emptyQuestion("files", "a"))[0][0]).toBe("filled");
  });

  it("calls answers by their names", () => {
    expect(valueName(roof, "flach")).toBe("Flachdach");
    expect(valueName(tilt, 7.5)).toBe("7,5 Grad");
    expect(testWords(roof, "Dach", { op: "isNot", value: "flach" })).toBe(
      "„Dach“ ist nicht Flachdach"
    );
    expect(testWords(tilt, "Neigung", { op: "empty", value: null })).toBe(
      "„Neigung“ ist leer"
    );
  });
});
