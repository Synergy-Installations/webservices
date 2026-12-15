import { describe, it, expect } from "vitest";
import {
  compareStepTemplates,
  normalizeLabel,
  parseApplyTemplatesInput,
  pickTemplateForSubmit,
  planTemplateSteps,
  selectedOptionLabels,
  templateServiceKeysOf,
  textToStepDescription,
} from "../templateMatching";
import type { StepTemplate, TemplateService } from "../stepTemplates";

/** Answers of an Anfrage as the funnel stores them. */
const answers = (picked: Record<string, string[]>) => ({
  data: Object.fromEntries(
    Object.entries(picked).map(([question, options]) => [
      question,
      {
        title: question,
        form: {
          [`${question}-cards`]: {
            uid: `${question}-cards`,
            selected: { selectedOptions: options },
          },
        },
      },
    ])
  ),
});

const SERVICES: Record<string, TemplateService> = {
  pv: { label: "PV-Module", aliases: ["Paneele", "Panels"] },
  speicher: { label: "Speicher", aliases: ["Speicher", "Battery storage"] },
  wallbox: { label: "Wallbox", aliases: ["Wallbox"] },
};

const steps = (...titles: string[]) => titles.map((title) => ({ title }));

const PV: StepTemplate = {
  id: "pv",
  title: "PV-Anlage",
  description: "",
  services: ["pv"],
  isDefault: true,
  steps: steps("Anfrage prüfen", "Angebot", "Montage", "Abgeschlossen"),
};
const PV_SPEICHER: StepTemplate = {
  id: "pv-speicher",
  title: "PV-Anlage mit Speicher",
  description: "",
  services: ["pv", "speicher"],
  steps: steps(
    "Anfrage prüfen",
    "Angebot",
    "Montage",
    "Speicher anschließen",
    "Abgeschlossen"
  ),
};
const SPEICHER: StepTemplate = {
  id: "speicher",
  title: "Speicher nachrüsten",
  description: "",
  services: ["speicher"],
  steps: steps("Anfrage prüfen", "Speicher montieren", "Abgeschlossen"),
};
const WALLBOX: StepTemplate = {
  id: "wallbox",
  title: "Wallbox",
  description: "",
  services: ["wallbox"],
  steps: steps("Anfrage prüfen", "Wallbox montieren", "Abgeschlossen"),
};
const GENERIC: StepTemplate = {
  id: "kurz",
  title: "Kurz",
  description: "",
  services: [],
  steps: steps("Anfrage prüfen", "Erledigt"),
};
const TEMPLATES = [PV, PV_SPEICHER, SPEICHER, WALLBOX];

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

describe("selectedOptionLabels", () => {
  it("lists every picked option, without the contact form", () => {
    const submit = answers({ Komponenten: ["Paneele", " Speicher "] });
    (submit.data as Record<string, unknown>).submit = {
      title: "Kontakt",
      form: {
        "submit-form-referral": {
          uid: "submit-form-referral",
          selected: { selectedOptions: ["Messe"] },
        },
      },
    };
    expect(selectedOptionLabels(submit)).toEqual(["Paneele", "Speicher"]);
  });

  it("reads answers kept in Maps, as Mongoose returns them", () => {
    const form = new Map([
      ["cards", { uid: "cards", selected: { selectedOptions: ["Wallbox"] } }],
    ]);
    const data = new Map([["komponenten", { title: "Komponenten", form }]]);
    expect(selectedOptionLabels({ data })).toEqual(["Wallbox"]);
  });

  it("skips what is not a picked option", () => {
    expect(selectedOptionLabels(null)).toEqual([]);
    expect(selectedOptionLabels({ data: "kaputt" })).toEqual([]);
    expect(
      selectedOptionLabels({
        data: {
          q: {
            form: {
              a: null,
              b: { selected: { inputValue: "Text" } },
              c: { selected: { selectedOptions: [1, "", "  ", "Speicher"] } },
            },
          },
        },
      })
    ).toEqual(["Speicher"]);
  });
});

describe("templateServiceKeysOf", () => {
  it("recognises services in both languages, case and accents aside", () => {
    expect(
      templateServiceKeysOf(
        answers({ Components: ["panels", "BATTERY STORAGE"] }),
        SERVICES
      )
    ).toEqual(["pv", "speicher"]);
    expect(
      templateServiceKeysOf(answers({ Komponenten: ["Wallbox"] }), SERVICES)
    ).toEqual(["wallbox"]);
  });

  it("finds nothing in answers without such services", () => {
    expect(
      templateServiceKeysOf(answers({ Untergrund: ["Ziegel"] }), SERVICES)
    ).toEqual([]);
    expect(templateServiceKeysOf({ data: {} }, SERVICES)).toEqual([]);
  });

  it("knows the options of the real funnel", () => {
    expect(
      templateServiceKeysOf(
        answers({
          Komponenten: ["Paneele", "Speicher", "Wallbox"],
          Schnittstelle: ["Solarpaneele / Solarmodule"],
        })
      )
    ).toEqual(["pv", "speicher", "wallbox"]);
  });
});

describe("compareStepTemplates", () => {
  const compare = (serviceKeys: string[], stepTitles: string[] = []) =>
    compareStepTemplates({ serviceKeys, stepTitles, templates: TEMPLATES });

  it("recommends the template that covers the most services", () => {
    const rows = compare(["pv", "speicher"]);
    expect(rows.map((row) => row.template.id)).toEqual([
      "pv-speicher",
      "pv",
      "speicher",
      "wallbox",
    ]);
    expect(rows.map((row) => row.recommended)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(rows.map((row) => row.fits)).toEqual([true, true, true, false]);
    expect(rows[3].missing).toEqual(["wallbox"]);
  });

  it("does not recommend a template whose services the Anfrage lacks", () => {
    const rows = compare(["pv"]);
    expect(rows[0].template.id).toBe("pv");
    expect(rows[0].recommended).toBe(true);
    // Partly matching before not matching at all.
    expect(rows[1].template.id).toBe("pv-speicher");
    expect(rows[1].fits).toBe(false);
    expect(rows[1].matched).toEqual(["pv"]);
    expect(rows[1].missing).toEqual(["speicher"]);
  });

  it("without services nothing is recommended and the default comes first", () => {
    const rows = compare([]);
    expect(rows.some((row) => row.recommended)).toBe(false);
    expect(rows[0].template.id).toBe("pv");
    expect(rows.map((row) => row.template.id)).toEqual([
      "pv",
      "pv-speicher",
      "speicher",
      "wallbox",
    ]);
  });

  it("a template without services fits every Anfrage, after matching ones", () => {
    const rows = compareStepTemplates({
      serviceKeys: ["wallbox"],
      stepTitles: [],
      templates: [GENERIC, WALLBOX],
    });
    expect(rows.map((row) => row.template.id)).toEqual(["wallbox", "kurz"]);
    expect(rows[1].fits).toBe(true);
    expect(rows[1].recommended).toBe(false);
  });

  it("names what the Anfrage asks for beyond a template", () => {
    const rows = compare(["speicher", "wallbox"]);
    expect(
      rows.map((row) => [row.template.id, row.recommended, row.notCovered])
    ).toEqual([
      ["speicher", true, ["wallbox"]],
      ["wallbox", false, ["speicher"]],
      ["pv-speicher", false, ["wallbox"]],
      ["pv", false, ["speicher", "wallbox"]],
    ]);
    expect(compare(["pv", "speicher"])[0].notCovered).toEqual([]);
  });

  it("marks the steps the Anfrage has already", () => {
    const [row] = compare(["wallbox"], ["anfrage PRÜFEN", "Eigener Schritt"]);
    expect(row.template.id).toBe("wallbox");
    expect(row.steps).toEqual([
      { title: "Anfrage prüfen", exists: true },
      { title: "Wallbox montieren", exists: false },
      { title: "Abgeschlossen", exists: false },
    ]);
    expect(row.missingSteps).toBe(2);
  });
});

describe("pickTemplateForSubmit", () => {
  it("takes the recommended template", () => {
    expect(pickTemplateForSubmit(["speicher"], TEMPLATES)?.id).toBe("speicher");
    expect(pickTemplateForSubmit(["speicher", "pv"], TEMPLATES)?.id).toBe(
      "pv-speicher"
    );
  });

  it("falls back to the default template, else to none", () => {
    expect(pickTemplateForSubmit([], TEMPLATES)?.id).toBe("pv");
    expect(pickTemplateForSubmit([], [SPEICHER, WALLBOX])).toBeNull();
  });
});

describe("planTemplateSteps", () => {
  it("creates every step in the order of the template", () => {
    expect(planTemplateSteps([WALLBOX], [])).toEqual([
      { title: "Anfrage prüfen", order: 1 },
      { title: "Wallbox montieren", order: 2 },
      { title: "Abgeschlossen", order: 3 },
    ]);
  });

  it("adds only missing steps, before the next step of the template", () => {
    const existing = [
      { title: "Anfrage prüfen", order: 1 },
      { title: "Angebot", order: 2 },
      { title: "montage", order: 3 },
      { title: "Abgeschlossen", order: 4 },
    ];
    expect(planTemplateSteps([PV_SPEICHER], existing)).toEqual([
      { title: "Speicher anschließen", order: 3.5 },
    ]);
  });

  it("appends steps that come after everything the Anfrage has", () => {
    const existing = [
      { title: "Anfrage prüfen", order: 1 },
      { title: "Eigener Schritt", order: 7 },
    ];
    expect(planTemplateSteps([SPEICHER], existing)).toEqual([
      { title: "Speicher montieren", order: 8 },
      { title: "Abgeschlossen", order: 9 },
    ]);
  });

  it("puts a missing first step before the steps it precedes", () => {
    const existing = [
      { title: "Speicher montieren", order: 1 },
      { title: "Abgeschlossen", order: 2 },
    ];
    expect(planTemplateSteps([SPEICHER], existing)).toEqual([
      { title: "Anfrage prüfen", order: 0.5 },
    ]);
  });

  it("creates each title once across several templates", () => {
    const planned = planTemplateSteps([PV, WALLBOX], []);
    expect(planned.map((step) => step.title)).toEqual([
      "Anfrage prüfen",
      "Angebot",
      "Montage",
      "Abgeschlossen",
      "Wallbox montieren",
    ]);
    // "Wallbox montieren" goes before "Abgeschlossen" of the first template.
    const orders = Object.fromEntries(
      planned.map((step) => [step.title, step.order])
    );
    expect(orders["Wallbox montieren"]).toBeGreaterThan(orders["Montage"]);
    expect(orders["Wallbox montieren"]).toBeLessThan(orders["Abgeschlossen"]);
  });

  it("needs nothing when every step is there", () => {
    expect(
      planTemplateSteps([GENERIC], steps("ERLEDIGT", "Anfrage prüfen"))
    ).toEqual([]);
  });

  it("copes with steps without order and adds descriptions", () => {
    const template: StepTemplate = {
      ...GENERIC,
      steps: [
        { title: "Anfrage prüfen" },
        { title: " Erledigt ", description: "Alles fertig.\n\nDanke." },
      ],
    };
    expect(
      planTemplateSteps(
        [template],
        [{ title: "Anfrage prüfen", order: "kaputt" }]
      )
    ).toEqual([
      {
        title: "Erledigt",
        order: 2,
        description: textToStepDescription("Alles fertig.\n\nDanke."),
      },
    ]);
  });
});

describe("textToStepDescription", () => {
  it("makes one paragraph per block, as the step editor stores it", () => {
    expect(
      textToStepDescription("Erste Zeile\nweiter\n\n Zweiter Absatz ")
    ).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Erste Zeile weiter" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Zweiter Absatz" }],
        },
      ],
    });
    expect(textToStepDescription("  ")).toEqual({ type: "doc", content: [] });
  });
});

describe("parseApplyTemplatesInput", () => {
  it("returns the chosen templates once, in the order sent", () => {
    const result = parseApplyTemplatesInput(
      { templateIds: ["wallbox", "pv", "wallbox"] },
      TEMPLATES
    );
    expect(
      "templates" in result && result.templates.map((template) => template.id)
    ).toEqual(["wallbox", "pv"]);
  });

  it("refuses unknown or missing templates", () => {
    expect(
      parseApplyTemplatesInput({ templateIds: ["gibts-nicht"] }, TEMPLATES)
    ).toEqual({ error: "Diese Vorlage gibt es nicht." });
    expect(parseApplyTemplatesInput({ templateIds: [1] }, TEMPLATES)).toEqual({
      error: "Diese Vorlage gibt es nicht.",
    });
    for (const body of [null, {}, { templateIds: [] }, { templateIds: "pv" }]) {
      expect(parseApplyTemplatesInput(body, TEMPLATES)).toEqual({
        error: "Bitte eine Vorlage wählen.",
      });
    }
  });
});
