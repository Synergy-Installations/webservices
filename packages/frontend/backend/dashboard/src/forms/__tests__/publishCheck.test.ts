import { describe, expect, it } from "vitest";
import {
  type QuestionnaireDefinition,
  readDefinition,
  withoutKind,
  withoutReferences,
} from "../definition";
import { publishProblems } from "../publishCheck";
import { starterDefinition } from "../starters";

const context = {
  privacyUrl: "https://example.com/datenschutz",
  hasMontage: false,
  hasPv: false,
  configurators: {},
};
const start = starterDefinition("contact");
const contactPage = start.pages[0];
const texts = (
  pages: unknown[],
  extra: Partial<QuestionnaireDefinition> = {}
) =>
  publishProblems(readDefinition({ ...start, ...extra, pages }), context).map(
    ({ text }) => text
  );
const yesNo = (key: string) => ({ kind: "yesNo", key, title: key });
const yes = (question: string) => ({ question, op: "is", value: true });

describe("publishProblems", () => {
  it("finds pages nobody gets to and circles", () => {
    const found = texts([
      {
        key: "a",
        title: "A",
        questions: [yesNo("x")],
        jumps: [{ to: "kontakt" }],
      },
      { key: "b", title: "B", questions: [yesNo("y")] },
      { ...contactPage, jumps: [{ if: yes("x"), to: "a" }] },
    ]);
    expect(found).toContain("Zu „B“ kommt niemand: Keine Seite führt dorthin.");
    expect(found.filter((text) => text.includes("im Kreis"))).toHaveLength(2);
  });

  it("wants the contact and the consent on every way", () => {
    const found = texts([
      {
        key: "a",
        title: "A",
        questions: [yesNo("x")],
        jumps: [{ if: yes("x"), to: "end" }],
      },
      contactPage,
    ]);
    expect(found).toEqual([
      expect.stringContaining("an der Frage „Kontakt“ vorbeikommen"),
      expect.stringContaining("an der Zustimmung zum Datenschutz vorbeikommen"),
    ]);
    expect(texts([{ key: "a", questions: [yesNo("x")] }])).toEqual([
      expect.stringContaining("Es fehlt die Frage „Kontakt“"),
      expect.stringContaining("Es fehlt die Zustimmung"),
    ]);
  });

  it("finds empty choices and questions that ask too early", () => {
    expect(
      texts([
        {
          key: "a",
          title: "A",
          questions: [
            { kind: "choice", key: "c", title: "Farbe" },
            { ...yesNo("x"), showIf: yes("spaeter") },
            yesNo("spaeter"),
          ],
        },
        contactPage,
      ])
    ).toEqual([
      "„Farbe“ hat noch keine Antworten zur Auswahl.",
      expect.stringContaining("erst später kommt"),
    ]);
  });

  it("only redirects to https", () => {
    const after = { kind: "redirect", title: "", text: "", url: "" } as const;
    expect(
      texts([contactPage], { after: { ...after, url: "http://example.com" } })
    ).toHaveLength(1);
    expect(
      texts([contactPage], {
        after: { ...after, url: "https://example.com/x" },
      })
    ).toEqual([]);
  });

  it("says which functions are switched off", () => {
    expect(
      texts([
        {
          key: "a",
          title: "A",
          questions: [
            { kind: "montage", key: "m", title: "T" },
            { kind: "pv", key: "p", title: "P" },
          ],
        },
        contactPage,
      ])
    ).toEqual([
      expect.stringContaining("Montagetermine kann der Kunde nur wählen"),
      expect.stringContaining("„Eigene PV-Konfiguratoren“"),
      expect.stringContaining("fehlt die Adresse der Baustelle"),
    ]);
  });
});

it("finds conditions that can never be true", () => {
  const found = texts([
    {
      key: "a",
      title: "A",
      questions: [
        {
          kind: "choice",
          key: "dach",
          title: "Dach",
          options: [{ key: "flach", label: "Flach" }],
        },
        { kind: "number", key: "zahl", title: "Fläche" },
        {
          ...yesNo("Kran"),
          key: "kran",
          showIf: { question: "dach", op: "is", value: "steil" },
        },
      ],
      jumps: [
        { if: { question: "zahl", op: "min", value: "viel" }, to: "kontakt" },
      ],
    },
    contactPage,
  ]);
  expect(found).toEqual([
    "„A“: Bei „Weiter zu“ muss bei „Fläche“ eine Zahl stehen.",
    "„Kran“: Bei „Nur zeigen, wenn“ steht eine Antwort, die es bei „Dach“ nicht mehr gibt.",
  ]);
});

it("a deleted question goes out of every condition", () => {
  const definition = readDefinition({
    pages: [
      {
        key: "a",
        questions: [yesNo("x"), { ...yesNo("y"), showIf: yes("x") }],
        jumps: [{ if: yes("x"), to: "b" }],
      },
      { key: "b", title: "B" },
    ],
  });
  const after = withoutReferences(definition, {
    question: (key) => key === "x",
  });
  expect(after.pages[0].questions[1].showIf).toBeNull();
  expect(after.pages[0].jumps).toEqual([]);
});

describe("the PV question", () => {
  const withPv = (configurator: string) =>
    readDefinition({
      ...start,
      pages: [
        {
          key: "plan",
          title: "Ihre Anlage",
          text: "Planen Sie selbst.",
          questions: [{ kind: "pv", key: "pv", title: "PV", configurator }],
        },
        {
          ...contactPage,
          questions: [
            { ...yesNo("x"), showIf: { question: "pv", op: "filled" } },
            ...contactPage.questions,
          ],
        },
      ],
    });

  it("only takes a configurator there is", () => {
    const problems = (configurator: string) =>
      publishProblems(withPv(configurator), {
        ...context,
        hasPv: true,
        configurators: { a: "Haus" },
      }).map(({ text }) => text);
    expect(problems("")).toEqual([]);
    expect(problems("a")).toEqual([]);
    expect(problems("weg")).toEqual([
      expect.stringContaining("gibt es nicht mehr"),
    ]);
  });

  it("leaves nothing behind when it is switched off", () => {
    const [plan, contact] = withoutKind(withPv(""), "pv").pages;
    expect(plan).toMatchObject({ title: "", text: "", questions: [] });
    expect(contact.questions[0].showIf).toBeNull();
  });
});
