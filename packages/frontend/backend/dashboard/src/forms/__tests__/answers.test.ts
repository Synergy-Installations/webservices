import { describe, expect, it } from "vitest";
import { type AnswerRules, checkAnswers } from "../answers";
import { readDefinition } from "../definition";
import { formWords } from "../texts";

const rules: AnswerRules = {
  words: formWords("de"),
  today: "2027-01-10",
  maxFileMb: 10,
  language: "de" as const,
};
const check = (question: Record<string, unknown>, answer: unknown) => {
  const result = checkAnswers(
    readDefinition({ pages: [{ questions: [{ key: "q", ...question }] }] }),
    { q: answer },
    rules
  );
  return "errors" in result ? result.errors : result.value.answers.q;
};

describe("checkAnswers", () => {
  it("takes only options the question has", () => {
    const options = [
      { key: "a", label: "A" },
      { key: "b", label: "B" },
    ];
    expect(check({ kind: "choice", options }, "b")).toBe("b");
    expect(check({ kind: "choice", options }, "c")).toBeUndefined();
    expect(check({ kind: "choice", options, required: true }, "c")).toEqual({
      q: "Bitte auswählen.",
    });
    expect(check({ kind: "multiple", options }, ["b", "a", "x"])).toEqual([
      "a",
      "b",
    ]);
  });

  it("checks numbers against their limits", () => {
    const question = { kind: "number", min: 1, max: 20, step: 0.5 };
    expect(check(question, "7,3")).toBe(7.3);
    expect(check({ ...question, hasSlider: true }, 7.3)).toBe(7.5);
    expect(check(question, 0)).toEqual({ q: "Mindestens 1." });
    expect(check(question, "viel")).toEqual({
      q: "Bitte eine Zahl eintragen.",
    });
    expect(check(question, "")).toBeUndefined();
  });

  it("needs name and address of the contact", () => {
    const contact = { name: "Eva Muster", email: "Eva@Example.com", phone: "" };
    expect(check({ kind: "contact" }, contact)).toEqual({
      ...contact,
      email: "eva@example.com",
    });
    expect(
      check({ kind: "contact", phone: "required" }, { email: "x" })
    ).toEqual({
      "q.name": "Bitte ausfüllen.",
      "q.email": "Bitte eine gültige E-Mail-Adresse eintragen.",
      "q.phone": "Bitte ausfüllen.",
    });
  });

  it("takes an address whole or not at all", () => {
    expect(check({ kind: "address" }, { street: "", zip: "" })).toBeUndefined();
    expect(check({ kind: "address" }, { street: "Weg 1" })).toEqual({
      "q.zip": "Bitte ausfüllen.",
      "q.city": "Bitte ausfüllen.",
    });
  });

  it("knows days", () => {
    expect(check({ kind: "date" }, "2027-02-30")).toBeUndefined();
    expect(check({ kind: "date", onlyFuture: true }, "2027-01-09")).toEqual({
      q: "Dieser Tag ist schon vorbei.",
    });
  });

  it("lets in only files that fit and that it handed out itself", () => {
    const file = {
      name: "dach.jpg",
      path: "/user-upload/funnel/abc/dach.jpg",
      size: 1000,
      type: "image/jpeg",
    };
    const files = (
      list: unknown[],
      extra: Partial<AnswerRules> = {},
      question: Record<string, unknown> = {}
    ) =>
      checkAnswers(
        readDefinition({
          pages: [{ questions: [{ kind: "files", key: "q", ...question }] }],
        }),
        { q: list },
        { ...rules, ...extra }
      );
    expect(files([file])).toMatchObject({ value: { answers: { q: [file] } } });
    expect(files([file], { isOwnFile: () => false })).toEqual({
      value: expect.objectContaining({ answers: {} }),
    });
    expect(files([{ ...file, name: "seite.html" }])).toMatchObject({
      errors: { q: expect.stringContaining("seite.html") },
    });
    expect(files([{ ...file, size: 11 * 1024 * 1024 }])).toMatchObject({
      errors: { q: expect.stringContaining("10 MB") },
    });
    expect(files([file, file, file], {}, { maxFiles: 2 })).toHaveProperty(
      "errors"
    );
  });

  it("does not ask for what was not shown", () => {
    const definition = readDefinition({
      pages: [
        {
          questions: [
            { kind: "yesNo", key: "a", title: "A" },
            {
              kind: "text",
              key: "b",
              title: "B",
              required: true,
              showIf: { question: "a", op: "is", value: true },
            },
          ],
        },
      ],
    });
    expect(checkAnswers(definition, { a: false, b: "alt" }, rules)).toEqual({
      value: expect.objectContaining({ answers: { a: false } }),
    });
    expect(checkAnswers(definition, { a: true }, rules)).toEqual({
      errors: { b: "Bitte ausfüllen." },
    });
  });
});
