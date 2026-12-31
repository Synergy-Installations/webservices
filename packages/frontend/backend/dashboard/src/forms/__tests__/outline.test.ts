import { describe, expect, it } from "vitest";
import { type FormOutline, outlineOf, withOutline } from "../outline";
import { starterDefinition } from "../starters";

const HEAT_PUMP: FormOutline = {
  titel: "Wärmepumpe",
  einleitung: "Ein paar Fragen zu Ihrem Haus.",
  seiten: [
    {
      titel: "Ihr Haus",
      fragen: [
        {
          art: "choice",
          titel: "Womit heizen Sie jetzt?",
          pflicht: true,
          antworten: ["Gas", "Öl", "Holz"],
        },
        {
          art: "number",
          titel: "Wie viel Öl im Jahr?",
          einheit: "Liter",
          von: 0,
          bis: 10_000,
          nur_wenn: { frage: "womit heizen sie jetzt?", antworten: ["Öl"] },
        },
      ],
    },
  ],
};
const valueOf = (result: ReturnType<typeof withOutline>) => {
  if ("error" in result) throw new Error(result.error);
  return result.value;
};

describe("a questionnaire in short", () => {
  it("becomes a whole one, with keys and conditions of ours", () => {
    const made = valueOf(withOutline(HEAT_PUMP, null));
    const [heating, oil] = made.pages[0].questions;
    expect(made.title).toBe("Wärmepumpe");
    expect(heating).toMatchObject({ kind: "choice", required: true });
    expect(heating.options.map(({ label }) => label)).toEqual([
      "Gas",
      "Öl",
      "Holz",
    ]);
    expect(oil).toMatchObject({ unit: "Liter", min: 0, max: 10_000 });
    expect(JSON.stringify(oil.showIf)).toContain(heating.key);
    expect(JSON.stringify(oil.showIf)).toContain(heating.options[1].key);
  });

  it("reads back as it was written", () => {
    const read = outlineOf(valueOf(withOutline(HEAT_PUMP, null)));
    expect(read.seiten[0].fragen[1]).toMatchObject({
      titel: "Wie viel Öl im Jahr?",
      nur_wenn: { frage: "Womit heizen Sie jetzt?", antworten: ["Öl"] },
      bedingung: null,
    });
  });

  it("keeps the keys of what stays, so old answers still fit", () => {
    const before = valueOf(withOutline(HEAT_PUMP, null));
    const read = outlineOf(before) as unknown as FormOutline;
    const [page] = read.seiten!;
    const after = valueOf(
      withOutline(
        {
          seiten: [
            {
              kennung: page.kennung,
              titel: "Haus",
              fragen: [
                { ...page.fragen[0], titel: "Womit heizen Sie?" },
                { art: "text", titel: "Baujahr?" },
              ],
            },
          ],
        },
        before
      )
    );
    const [first, second] = after.pages[0].questions;
    expect(after.title).toBe("Wärmepumpe");
    expect(after.pages[0].key).toBe(before.pages[0].key);
    expect(first.key).toBe(before.pages[0].questions[0].key);
    expect(first.options.map(({ key }) => key)).toEqual(
      before.pages[0].questions[0].options.map(({ key }) => key)
    );
    expect(second.key).not.toBe(before.pages[0].questions[1].key);
  });

  it.each([
    [{ frage: "Gibt es nicht?", antworten: ["Ja"] }],
    [{ frage: "Womit heizen Sie jetzt?", antworten: ["Sonne"] }],
  ])("says what is wrong with a condition: %j", (nur_wenn) => {
    const [page] = HEAT_PUMP.seiten!;
    const result = withOutline(
      {
        seiten: [
          {
            ...page,
            fragen: [page.fragen[0], { ...page.fragen[1], nur_wenn }],
          },
        ],
      },
      null
    );
    expect(result).toEqual({ error: expect.stringMatching(/[.!?]$/) });
  });

  it("leaves everything alone it says nothing about", () => {
    const before = starterDefinition("heatPump");
    expect(valueOf(withOutline({}, before))).toEqual(before);
  });
});
