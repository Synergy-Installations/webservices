import { describe, expect, it } from "vitest";
import { CLASSIC_TEMPLATE } from "../classicTemplate";
import { normalizeLabel } from "../normalizeLabel";
import {
  buildStepTemplate,
  EMPTY_SCOPE,
  STANDARD_TEMPLATE,
} from "../stepTemplates";
import {
  CODE_STEP_TEXTS,
  stepText,
  stepTextsFrom,
  textOfTemplateStep,
} from "../stepTexts";
import {
  CODE_TEMPLATES,
  parseTemplate,
  standardOf,
  StoredTemplate,
  templateChanges,
  templatesFrom,
} from "../templateList";
import {
  parseTemplateStepsInput,
  planTemplateSteps,
  templateStepKey,
  templateStepPosition,
} from "../templateMatching";

const stored = (over: Partial<StoredTemplate> = {}): StoredTemplate => ({
  key: "standard",
  name: "Unsere Schritte",
  description: "",
  version: 3,
  steps: [
    {
      key: "anfrage",
      title: "Erstgespräch",
      tasks: [{ title: "Anrufen" }],
      phase: 0,
      meaning: "",
      customer: "",
      informCustomer: false,
    },
  ],
  ...over,
});

describe("templatesFrom", () => {
  it("offers the Vorlagen of the code as long as nothing is stored", () => {
    const templates = templatesFrom([]);
    expect(templates.map((t) => [t.key, t.origin, t.version])).toEqual([
      ["standard", "code", 0],
      ["klassisch", "code", 0],
    ]);
    expect(templates[0].steps).toBe(STANDARD_TEMPLATE.steps);
  });

  it("has exactly one standard, whatever is stored", () => {
    const own = stored({ key: "eigene-1", name: "Kopie" });
    for (const chosen of [undefined, null, "klassisch", "eigene-1", "weg"]) {
      const templates = templatesFrom([own], chosen);
      expect(templates.filter((t) => t.isStandard)).toHaveLength(1);
      expect(standardOf(templates)).toBe(templates[0]);
    }
    expect(templatesFrom([own], "eigene-1")[0].key).toBe("eigene-1");
    expect(templatesFrom([own], "weg")[0].key).toBe("standard");
  });

  it("a changed one takes the place of the one in the code", () => {
    const [first] = templatesFrom([stored()]);
    expect(first).toMatchObject({
      origin: "changed",
      version: 3,
      name: "Unsere Schritte",
    });
  });
});

describe("CLASSIC_TEMPLATE", () => {
  it("is offered, but not picked by itself", () => {
    expect(templatesFrom([]).find((t) => t.isStandard)?.key).toBe("standard");
    expect(CLASSIC_TEMPLATE.steps.map((step) => step.title)).toEqual([
      "Anfrage bearbeiten",
      "Detail-Besichtigung",
      "Detail-Angebot",
      "Auftragsannahme",
      "Planung",
      "Materialbeschaffung",
      "Lager",
      "Baustellen-Koordination",
      "Montage durchführen",
      "Nacharbeit",
      "Ausgangsrechnung",
      "Abgeschlossen",
    ]);
  });

  it("proposes every step for every order", () => {
    const steps = buildStepTemplate(EMPTY_SCOPE, CLASSIC_TEMPLATE);
    expect(steps.every((step) => step.proposed)).toBe(true);
    expect(steps.flatMap((step) => step.tasks)).toHaveLength(
      CLASSIC_TEMPLATE.steps.flatMap((step) => step.tasks).length
    );
  });

  it("passes its own check, like the standard one", () => {
    for (const template of CODE_TEMPLATES) {
      const parsed = parseTemplate(template);
      expect(parsed).toHaveProperty("value");
      if (!("value" in parsed)) continue;
      expect(templateChanges(template, parsed.value)).toEqual([]);
    }
  });
});

describe("parseTemplate", () => {
  const input = (steps: unknown[], name = "Vorlage") => ({ name, steps });

  it("needs a name, a step and a name for every step", () => {
    expect(parseTemplate(null)).toHaveProperty("error");
    expect(parseTemplate(input([{ title: "A" }], " "))).toHaveProperty("error");
    expect(parseTemplate(input([]))).toEqual({
      error: "Die Vorlage braucht mindestens einen Schritt.",
    });
    expect(parseTemplate(input([{ title: "A" }, { title: " " }]))).toEqual({
      error: "Schritt 2 braucht einen Namen.",
    });
  });

  it("refuses the same name twice, whatever the case", () => {
    expect(
      parseTemplate(input([{ title: "Planung" }, { title: "PLANUNG " }]))
    ).toEqual({
      error: "„PLANUNG“ kommt doppelt vor. Jeder Name nur einmal.",
    });
  });

  it("keeps the keys of known steps and gives new ones their own", () => {
    const parsed = parseTemplate(
      input([
        { key: "montage", title: "Aufbau" },
        { title: "Montage" },
        { title: "Netz & Förderung" },
      ])
    );
    expect("value" in parsed && parsed.value.steps.map((s) => s.key)).toEqual([
      "montage",
      "montage-2",
      "netz-forderung",
    ]);
  });

  it("drops empty tasks and unknown conditions", () => {
    const parsed = parseTemplate(
      input([
        {
          title: "Montage",
          when: "egal",
          phase: 9,
          tasks: [
            { title: " " },
            { title: "Dach messen", when: "panels", needsPhoto: true },
          ],
        },
      ])
    );
    expect("value" in parsed && parsed.value.steps[0]).toMatchObject({
      when: null,
      phase: null,
      tasks: [{ title: "Dach messen", when: "panels", needsPhoto: true }],
    });
  });
});

describe("texts for customers", () => {
  it("an empty text gets the general sentence", () => {
    const [step] = stored().steps;
    expect(textOfTemplateStep(step).customer).toBe(
      "Wir melden uns, wenn wir etwas von Ihnen brauchen."
    );
  });

  it("a renamed step keeps its old text for old Anfragen", () => {
    const textOf = stepTextsFrom([
      { ...textOfTemplateStep(stored().steps[0]), meaning: "Wir rufen an." },
      ...CODE_STEP_TEXTS,
    ]);
    expect(textOf("erstgespräch").meaning).toBe("Wir rufen an.");
    expect(textOf("Anfragebearbeitung")).toEqual(
      stepText("Anfragebearbeitung")
    );
  });

  it("tells customers about the four big steps", () => {
    const informed = STANDARD_TEMPLATE.steps
      .filter((step) => step.informCustomer)
      .map((step) => step.title);
    expect(informed).toEqual([
      "Angebot",
      "Auftragsannahme",
      "Montage",
      "Abgeschlossen",
    ]);
  });
});

describe("steps from a Vorlage", () => {
  const template = buildStepTemplate(EMPTY_SCOPE, stored());

  it("can be made with tasks to tick instead of a text", () => {
    const [step] = planTemplateSteps(template, ["anfrage"], [], {
      asTasks: true,
    });
    expect(step.tasks).toEqual([{ title: "Anrufen", needsPhoto: false }]);
    expect(step).not.toHaveProperty("description");
  });

  it("knows which tasks need a photo", () => {
    const [step] = planTemplateSteps(
      buildStepTemplate({ ...EMPTY_SCOPE, handover: "uess" }),
      ["montage"],
      [],
      { asTasks: true }
    );
    expect(
      step.tasks?.filter((task) => task.needsPhoto).map((task) => task.title)
    ).toEqual([
      "Unterkonstruktion montieren, kontrollieren, Fotos senden",
      "Kabelweg und Potenzialausgleich montieren, Fotos senden",
      "Strings messen, Fotos senden",
      "Überspannungsschutz im Generatoranschlusskasten montieren, Fotos senden",
    ]);
  });

  it("two clicks at once use the same key, a renamed step does not block", () => {
    const first = templateStepKey("Montage", [undefined, "planung"]);
    expect(templateStepKey("Montage", [undefined, "planung"])).toBe(first);
    expect(first).toBe(normalizeLabel("Montage"));
    const second = templateStepKey("Montage", [first]);
    expect(second).not.toBe(first);
    expect(templateStepKey("Montage", [first, second])).not.toBe(second);
  });

  it("are asked for by Vorlage; without one the first counts", () => {
    const templates = templatesFrom([stored()]);
    expect(
      parseTemplateStepsInput({ stepKeys: ["anfrage"] }, templates)
    ).toMatchObject({ template: { key: "standard" }, stepKeys: ["anfrage"] });
    expect(
      parseTemplateStepsInput(
        { templateKey: "klassisch", stepKeys: ["lager"] },
        templates
      )
    ).toMatchObject({ template: { key: "klassisch" }, stepKeys: ["lager"] });
    expect(
      parseTemplateStepsInput({ stepKeys: ["montage"] }, templates)
    ).toHaveProperty("error");
    expect(
      parseTemplateStepsInput({ templateKey: "x", stepKeys: ["a"] }, templates)
    ).toHaveProperty("error");
  });

  it("have a place in the work, also with a new name", () => {
    expect(templateStepPosition("Planung")).toBe(4);
    expect(templateStepPosition("Erstgespräch")).toBeNull();
    expect(templateStepPosition("erstgesprach", stored().steps)).toBe(0);
  });
});
