import { describe, it, expect } from "vitest";
import {
  compareWithSteps,
  normalizeLabel,
  parseTemplateStepsInput,
  pickedOptions,
  planTemplateSteps,
  scopeIsKnown,
  submitScopeOf,
  tasksToStepDescription,
  templateStepPosition,
  templateStepsForNewSubmit,
} from "../templateMatching";
import { buildStepTemplate, EMPTY_SCOPE, STEP_KEYS } from "../stepTemplates";

/** Answers of an Anfrage as the funnel stores them, by form uid. */
const answers = (picked: Record<string, string[]>) => ({
  data: Object.fromEntries(
    Object.entries(picked).map(([uid, options]) => [
      `${uid}-page`,
      {
        title: uid,
        form: {
          [`${uid}-x1y2z`]: { uid, selected: { selectedOptions: options } },
        },
      },
    ])
  ),
});

const HANDOVER = "interested-products-schnittstelle";
const COMPONENTS = "interested-products-komponenten-cards";
const GROUND = "interested-products-dachtyp";

describe("normalizeLabel", () => {
  it("ignores case, accents, ß and extra spaces", () => {
    expect(normalizeLabel("  Überspannungs  Schutz ")).toBe(
      "uberspannungs schutz"
    );
    expect(normalizeLabel("Straße")).toBe("strasse");
    expect(normalizeLabel(null)).toBe("");
    expect(normalizeLabel(12)).toBe("12");
  });
});

describe("pickedOptions", () => {
  it("sorts the options by question, not by their text", () => {
    // "Speicher" stands in both questions.
    expect(
      pickedOptions(
        answers({
          [HANDOVER]: ["Speicher"],
          [COMPONENTS]: [" Paneele ", "Wallbox"],
          [GROUND]: ["Ziegel"],
          "submit-form-select-single": ["Messe"],
        })
      )
    ).toEqual({
      handover: ["Speicher"],
      components: ["Paneele", "Wallbox"],
      ground: ["Ziegel"],
    });
  });

  it("reads answers kept in Maps, as Mongoose returns them", () => {
    const form = new Map([
      [
        "cards",
        { uid: COMPONENTS, selected: { selectedOptions: ["Wallbox"] } },
      ],
    ]);
    const data = new Map([["komponenten", { title: "Komponenten", form }]]);
    expect(pickedOptions({ data }).components).toEqual(["Wallbox"]);
  });

  it("skips what is not a picked option", () => {
    const empty = { handover: [], components: [], ground: [] };
    expect(pickedOptions(null)).toEqual(empty);
    expect(pickedOptions({ data: "kaputt" })).toEqual(empty);
    expect(
      pickedOptions({
        data: {
          q: {
            form: {
              a: null,
              b: { uid: COMPONENTS, selected: { inputValue: "Text" } },
              c: {
                uid: COMPONENTS,
                selected: { selectedOptions: [1, "", "  ", "Speicher"] },
              },
              d: { selected: { selectedOptions: ["Wallbox"] } },
            },
          },
        },
      }).components
    ).toEqual(["Speicher"]);
  });
});

describe("submitScopeOf", () => {
  it("takes the farthest handover and the components in work order", () => {
    expect(
      submitScopeOf(
        answers({
          [HANDOVER]: [
            "Solarpaneele / Solarmodule",
            "Überspannungsschutz (ÜSS)",
          ],
          [COMPONENTS]: ["Wallbox", "paneele", "WECHSELRICHTER"],
        })
      )
    ).toEqual({
      handover: "uess",
      components: ["paneele", "wechselrichter", "wallbox"],
      extraWork: false,
      specialGround: false,
    });
  });

  it("reads the funnel of 2025", () => {
    expect(
      submitScopeOf(
        answers({
          [HANDOVER]: [
            "Dachmontage + Kabelweg",
            "Dachmontage + Kabelweg + Wechselrichter + Speicher",
          ],
        })
      ).handover
    ).toBe("speicher");
    expect(
      submitScopeOf(answers({ [HANDOVER]: ["Dachmontage + Kabelweg"] }))
        .handover
    ).toBe("kabelweg");
  });

  it("extra work, an unusual ground and English options", () => {
    expect(
      submitScopeOf(
        answers({
          [HANDOVER]: ["Additional work", "AC installation"],
          [COMPONENTS]: ["Battery storage"],
          [GROUND]: ["Andere/Spezial"],
        })
      )
    ).toEqual({
      handover: "ac",
      components: ["speicher"],
      extraWork: true,
      specialGround: true,
    });
  });

  it("takes the components of an Anfrage entered by hand", () => {
    expect(
      submitScopeOf({ manual: { services: ["Speicher", "Wallbox"] } })
    ).toEqual({ ...EMPTY_SCOPE, components: ["speicher", "wallbox"] });
  });

  it("knows nothing without such answers", () => {
    const scope = submitScopeOf(answers({ [GROUND]: ["Ziegel"] }));
    expect(scope).toEqual(EMPTY_SCOPE);
    expect(scopeIsKnown(scope)).toBe(false);
    expect(scopeIsKnown({ ...EMPTY_SCOPE, extraWork: true })).toBe(true);
  });
});

describe("compareWithSteps", () => {
  it("marks the steps the Anfrage has already", () => {
    const rows = compareWithSteps(buildStepTemplate(EMPTY_SCOPE), [
      " angebot ",
      "Eigener Schritt",
    ]);
    expect(rows.filter((row) => row.exists).map((row) => row.key)).toEqual([
      "angebot",
    ]);
  });
});

describe("templateStepsForNewSubmit", () => {
  it("the proposed steps of a funnel Anfrage", () => {
    const steps = templateStepsForNewSubmit(
      answers({
        [HANDOVER]: ["Überspannungsschutz (ÜSS)"],
        [COMPONENTS]: ["Unterkonstruktion"],
      })
    );
    expect(steps.every((step) => step.proposed)).toBe(true);
    expect(steps.map((step) => step.key)).not.toContain("inbetriebnahme");
    expect(steps[0].title).toBe("Anfragebearbeitung");
  });

  it("a funnel Anfrage without such answers gets the frame", () => {
    expect(templateStepsForNewSubmit({ data: {} }).length).toBeGreaterThan(0);
  });

  it("entered by hand without components: none, the office chooses", () => {
    expect(templateStepsForNewSubmit({ manual: { services: [] } })).toEqual([]);
    expect(
      templateStepsForNewSubmit({ manual: { services: ["Wallbox"] } }).length
    ).toBeGreaterThan(0);
  });
});

/** A short Vorlage for the order tests. */
const template = (...titles: string[]) =>
  titles.map((title, index) => ({
    key: STEP_KEYS[index],
    title,
    tasks: [] as string[],
  }));
const ALL = template("Anfrage", "Angebot", "Montage", "Rechnung", "Fertig");
const keysOf = (...titles: string[]) =>
  ALL.filter((step) => titles.includes(step.title)).map((step) => step.key);

describe("planTemplateSteps", () => {
  it("creates the chosen steps in the order of the Vorlage", () => {
    expect(
      planTemplateSteps(ALL, keysOf("Anfrage", "Montage", "Fertig"), [])
    ).toEqual([
      { title: "Anfrage", order: 1 },
      { title: "Montage", order: 2 },
      { title: "Fertig", order: 3 },
    ]);
  });

  it("adds a missing step before the next step the Anfrage has", () => {
    const existing = [
      { title: "Anfrage", order: 1 },
      { title: "montage", order: 2 },
      { title: "Fertig", order: 3 },
    ];
    expect(planTemplateSteps(ALL, keysOf("Angebot"), existing)).toEqual([
      { title: "Angebot", order: 1.5 },
    ]);
    expect(planTemplateSteps(ALL, keysOf("Rechnung"), existing)).toEqual([
      { title: "Rechnung", order: 2.5 },
    ]);
  });

  it("appends steps that come after everything the Anfrage has", () => {
    const existing = [
      { title: "Anfrage", order: 1 },
      { title: "Eigener Schritt", order: 7 },
    ];
    expect(
      planTemplateSteps(ALL, keysOf("Rechnung", "Fertig"), existing)
    ).toEqual([
      { title: "Rechnung", order: 8 },
      { title: "Fertig", order: 9 },
    ]);
  });

  it("puts a missing first step before the steps it precedes", () => {
    const existing = [{ title: "Montage", order: 1 }];
    expect(planTemplateSteps(ALL, keysOf("Anfrage"), existing)).toEqual([
      { title: "Anfrage", order: 0.5 },
    ]);
  });

  it("skips steps that are there or not chosen", () => {
    expect(
      planTemplateSteps(ALL, keysOf("Anfrage"), [{ title: "ANFRAGE" }])
    ).toEqual([]);
    expect(planTemplateSteps(ALL, [], [])).toEqual([]);
  });

  it("copes with steps without order and lists the tasks", () => {
    const withTasks = [
      ALL[0],
      { ...ALL[1], title: " Angebot ", tasks: ["Erstellen", "Senden"] },
    ];
    expect(
      planTemplateSteps(withTasks, keysOf("Angebot"), [
        { title: "Anfrage", order: "kaputt" },
      ])
    ).toEqual([
      {
        title: "Angebot",
        order: 2,
        description: tasksToStepDescription(["Erstellen", "Senden"]),
      },
    ]);
  });
});

describe("templateStepPosition", () => {
  it("follows the work", () => {
    const titles = buildStepTemplate(EMPTY_SCOPE).map((step) => step.title);
    const positions = titles.map((title) => templateStepPosition(title));
    expect(positions).toEqual(titles.map((_, index) => index));
    expect(templateStepPosition(" ANGEBOT ")).toBe(
      templateStepPosition("Angebot")
    );
  });

  it("knows no own steps", () => {
    expect(templateStepPosition("Dach ansehen")).toBeNull();
    expect(templateStepPosition(undefined)).toBeNull();
  });
});

describe("tasksToStepDescription", () => {
  it("makes a list, as the step editor stores it", () => {
    const item = (text: string) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    expect(tasksToStepDescription(["Anrufen", "Notieren"])).toEqual({
      type: "doc",
      content: [
        { type: "bulletList", content: [item("Anrufen"), item("Notieren")] },
      ],
    });
  });
});

describe("parseTemplateStepsInput", () => {
  it("returns the chosen steps once, in the order of the work", () => {
    expect(
      parseTemplateStepsInput({ stepKeys: ["montage", "anfrage", "montage"] })
    ).toMatchObject({ stepKeys: ["anfrage", "montage"] });
  });

  it("refuses unknown or missing steps", () => {
    for (const stepKeys of [["gibts-nicht"], [1], ["anfrage", "toString"]]) {
      expect(parseTemplateStepsInput({ stepKeys })).toEqual({
        error: "Diesen Schritt gibt es in der Vorlage nicht.",
      });
    }
    for (const body of [null, {}, { stepKeys: [] }, { stepKeys: "anfrage" }]) {
      expect(parseTemplateStepsInput(body)).toEqual({
        error: "Bitte mindestens einen Schritt wählen.",
      });
    }
  });
});
