import { describe, expect, it } from "vitest";
import { answeredQuestions, suggestionsFrom } from "../suggestions";
import { asked } from "./fixtures";

type Requirement = Parameters<
  typeof suggestionsFrom
>[0]["requirements"][number];
const need = (more: Partial<Requirement>): Requirement =>
  ({
    id: "meter",
    kind: "photo",
    title: "Foto vom Zählerkasten",
    hint: "Die Tür offen.",
    picture: "",
    isRequired: true,
    from: "customer",
    phase: 1,
    services: [{ key: "photovoltaik", name: "Photovoltaik" }],
    ...more,
  }) as Requirement;

const questions = answeredQuestions({
  haus: {
    title: "Haus",
    form: {
      verbrauch: {
        title: "Jahresverbrauch in kWh",
        selected: { inputValue: "4000" },
      },
      keller: {
        title: "Foto vom Zählerkasten hochladen",
        selected: { selectedFiles: [{ name: "a.jpg" }] },
      },
      dach: { title: "Foto vom Dach", selected: { selectedFiles: [] } },
      leer: { title: "Telefon", selected: { inputValue: " " } },
    },
  },
});
const known = (more: Partial<Requirement>) =>
  suggestionsFrom({ requirements: [need(more)], requests: [], questions })[0]
    ?.known;

describe("what a project still needs", () => {
  it("reads only the questions somebody has answered", () => {
    expect(questions).toEqual([
      { label: "Jahresverbrauch in kWh", hasFiles: false },
      { label: "Foto vom Zählerkasten hochladen", hasFiles: true },
    ]);
  });

  it("does not ask again for what the questionnaire holds", () => {
    expect(known({})).toBe("Foto vom Zählerkasten hochladen");
    expect(known({ kind: "answer", title: "Jahresverbrauch" })).toBe(
      "Jahresverbrauch in kWh"
    );
    expect(known({ title: "Foto vom Dach" })).toBeNull();
    // A typed answer is no photo of it.
    expect(known({ title: "Jahresverbrauch" })).toBeNull();
    // The crew has to look for itself.
    expect(known({ from: "crew" })).toBeNull();
  });

  it("leaves out what was asked for, and what the office has to do", () => {
    const suggest = (
      requests: Parameters<typeof suggestionsFrom>[0]["requests"],
      more: Partial<Requirement> = {}
    ) =>
      suggestionsFrom({ requirements: [need(more)], requests, questions: [] });
    expect(suggest([])).toHaveLength(1);
    expect(
      suggest([asked({ originKey: "photovoltaik:meter", title: "X" })])
    ).toEqual([]);
    expect(suggest([asked({ title: "foto vom zählerkasten" })])).toEqual([]);
    expect(suggest([asked({ state: "withdrawn" })])).toHaveLength(1);
    expect(suggest([], { from: "office" })).toEqual([]);
  });
});
