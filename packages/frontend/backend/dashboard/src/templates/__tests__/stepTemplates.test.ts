import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import {
  buildStepTemplate,
  COMPONENT_KEYS,
  COMPONENT_OPTIONS,
  EMPTY_SCOPE,
  EXTRA_WORK_ALIASES,
  HANDOVER_LEVELS,
  HANDOVER_OPTIONS,
  joinGerman,
  STEP_KEYS,
  STEP_TITLES,
  StepKey,
  SubmitScope,
} from "../stepTemplates";
import { normalizeLabel, submitScopeOf } from "../templateMatching";

const scope = (partial: Partial<SubmitScope>): SubmitScope => ({
  ...EMPTY_SCOPE,
  ...partial,
});

/** Keys of the proposed steps. */
const proposed = (input: Partial<SubmitScope>) =>
  buildStepTemplate(scope(input))
    .filter((step) => step.proposed)
    .map((step) => step.key);

/** Tasks of one step. */
const tasksOf = (input: Partial<SubmitScope>, key: string) =>
  buildStepTemplate(scope(input)).find((step) => step.key === key)?.tasks ?? [];

/** Every scope there is: all handovers, with every single component. */
const SCOPES: SubmitScope[] = [null, ...HANDOVER_LEVELS].flatMap((handover) =>
  [[], ...COMPONENT_KEYS.map((key) => [key]), [...COMPONENT_KEYS]].flatMap(
    (components) =>
      [false, true].map((extraWork) =>
        scope({ handover, components, extraWork, specialGround: extraWork })
      )
  )
);

/** The steps are written by hand: these checks catch slips before they ship. */
describe("buildStepTemplate", () => {
  it("has every step once, in the order of STEP_KEYS, with its title", () => {
    for (const input of SCOPES) {
      const steps = buildStepTemplate(input);
      expect(steps.map((step) => step.key)).toEqual([...STEP_KEYS]);
      for (const step of steps) {
        expect(step.title).toBe(STEP_TITLES[step.key as StepKey]);
        // Step titles are cut at 300 characters when saved.
        expect(step.title.length).toBeLessThanOrEqual(300);
        const tasks = step.tasks.map(normalizeLabel);
        expect(tasks.every(Boolean)).toBe(true);
        expect(new Set(tasks).size).toBe(tasks.length);
        // A step left out says when it would be proposed.
        if (!step.proposed) expect(step.hint).toBeTruthy();
      }
    }
  });

  it("each title once, so steps are found again by title", () => {
    const titles = Object.values(STEP_TITLES).map(normalizeLabel);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("always proposes the frame of an order", () => {
    for (const input of SCOPES) {
      expect(proposed(input)).toEqual(
        expect.arrayContaining([
          "anfrage",
          "angebot",
          "auftrag",
          "vorbereitung",
          "montage",
          "rechnung",
          "abgeschlossen",
        ])
      );
    }
  });

  it("a mounting structure up to the surge protection: no grid, no commissioning", () => {
    // A real Anfrage: Trapez, Schnittstelle ÜSS, Komponenten Unterkonstruktion.
    const input = {
      handover: "uess" as const,
      components: ["unterkonstruktion" as const],
    };
    expect(proposed(input)).toEqual([
      "anfrage",
      "angebot",
      "auftrag",
      "planung",
      "material",
      "vorbereitung",
      "montage",
      "rechnung",
      "abgeschlossen",
    ]);
    expect(tasksOf(input, "auftrag")).not.toContain("Netzantrag einreichen");
    expect(tasksOf(input, "material")).toContain("Unterkonstruktion bestellen");
    const mounting = tasksOf(input, "montage");
    expect(mounting).toContain("Paneele montieren");
    expect(mounting).toContain(
      "Überspannungsschutz im Generatoranschlusskasten montieren, Fotos senden"
    );
    expect(mounting.join(" ")).not.toMatch(/Wechselrichter|Speicher/);
  });

  it("a complete order up to the AC installation: the whole process", () => {
    const input = {
      handover: "ac" as const,
      components: ["paneele", "wechselrichter", "speicher", "wallbox"] as const,
    };
    expect(proposed({ ...input, components: [...input.components] })).toEqual([
      ...STEP_KEYS,
    ]);
    const all = { ...input, components: [...input.components] };
    expect(tasksOf(all, "auftrag")).toEqual(
      expect.arrayContaining([
        "Förderantrag erstellen",
        "Netzantrag einreichen",
      ])
    );
    expect(tasksOf(all, "material")).toContain(
      "Paneele, Wechselrichter, Speicher und Wallbox bestellen"
    );
    expect(tasksOf(all, "montage")).toEqual(
      expect.arrayContaining([
        "Wechselrichter montieren, Fotos senden",
        "Speicher montieren, Fotos senden",
        "Wallbox montieren, Fotos senden",
        "Anlage AC-seitig anschließen",
      ])
    );
  });

  it("AC installation without storage mounts no storage", () => {
    const input = { handover: "ac" as const, components: ["paneele" as const] };
    expect(tasksOf(input, "montage")).toContain(
      "Wechselrichter montieren, Fotos senden"
    );
    expect(tasksOf(input, "montage").join(" ")).not.toMatch(/Speicher/);
  });

  it("only a wallbox: no panels, no planning", () => {
    const input = { components: ["wallbox" as const] };
    expect(proposed(input)).not.toContain("planung");
    expect(tasksOf(input, "montage")).toEqual([
      "Platz für Wallbox prüfen",
      "Wallbox montieren, Fotos senden",
      "Übergabe an den Kunden, Dokumentation ablegen",
    ]);
  });

  it("material only when we supply components", () => {
    expect(proposed({ handover: "paneele" })).not.toContain("material");
    expect(
      proposed({ handover: "paneele", components: ["paneele"] })
    ).toContain("material");
  });

  it("a site visit for extra work or an unusual ground", () => {
    expect(proposed({ handover: "uess" })).not.toContain("besichtigung");
    expect(proposed({ extraWork: true })).toContain("besichtigung");
    expect(proposed({ specialGround: true })).toContain("besichtigung");
    expect(tasksOf({ extraWork: true }, "montage")).toContain(
      "Vereinbarte Zusatzarbeiten erledigen"
    );
  });

  it("knowing nothing: the frame and a general task", () => {
    expect(tasksOf({}, "montage")).toEqual([
      "Arbeiten laut Auftrag erledigen, Fotos senden",
      "Übergabe an den Kunden, Dokumentation ablegen",
    ]);
  });
});

describe("joinGerman", () => {
  it("lists with „und“", () => {
    expect(joinGerman([])).toBe("");
    expect(joinGerman(["A"])).toBe("A");
    expect(joinGerman(["A", "B"])).toBe("A und B");
    expect(joinGerman(["A", "B", "C"])).toBe("A, B und C");
  });
});

describe("answers of the funnel", () => {
  it("each option title means one thing per question", () => {
    for (const options of [HANDOVER_OPTIONS, COMPONENT_OPTIONS]) {
      const aliases = Object.values(options).flatMap((option) =>
        option.aliases.map(normalizeLabel)
      );
      expect(new Set(aliases).size).toBe(aliases.length);
    }
  });

  /** Option titles of a funnel question, as the funnel stores them. */
  const funnelOptions = (language: string, question: string): string[] => {
    const file = resolve(
      __dirname,
      "../../../../../shared/internationalization/messages",
      `${language}.json`
    );
    const messages = JSON.parse(readFileSync(file, "utf8"));
    const forms =
      messages.LandingPage.ContactUs.Funnel.questions[question].form;
    return Object.values(forms).flatMap((form: any) =>
      Object.values(form.options ?? {}).map((option: any) => option.title)
    );
  };

  /** An Anfrage that picked these options in the question with this uid. */
  const answer = (uid: string, options: string[]) => ({
    data: {
      page: {
        form: { field: { uid, selected: { selectedOptions: options } } },
      },
    },
  });

  it.each(["at-AT", "en"])(
    "recognises every option of „Schnittstelle“ in %s",
    (language) => {
      const options = funnelOptions(
        language,
        "interested-products-schnittstellen"
      );
      const read = options.map((option) =>
        submitScopeOf(answer("interested-products-schnittstelle", [option]))
      );
      const extra = options.findIndex((option) =>
        EXTRA_WORK_ALIASES.map(normalizeLabel).includes(normalizeLabel(option))
      );
      expect(extra).toBeGreaterThan(-1);
      read.forEach((result, index) => {
        if (index === extra) expect(result.extraWork).toBe(true);
        else expect(result.handover).not.toBeNull();
      });
      // Each option that is a handover is a different one.
      const handovers = read.map((result) => result.handover).filter(Boolean);
      expect(new Set(handovers).size).toBe(handovers.length);
    }
  );

  it.each(["at-AT", "en"])(
    "recognises every option of „Komponenten“ in %s",
    (language) => {
      const options = funnelOptions(
        language,
        "interested-products-komponenten"
      ).filter((option) => option);
      // Only the cards, not the details inside them (Glas-Folie, Ja, …).
      const cards = options.filter((option) =>
        Object.values(COMPONENT_OPTIONS).some((component) =>
          component.aliases.map(normalizeLabel).includes(normalizeLabel(option))
        )
      );
      expect(cards.length).toBe(9);
      const read = submitScopeOf(
        answer("interested-products-komponenten-cards", cards)
      );
      expect(read.components).toEqual(
        COMPONENT_KEYS.filter((key) => key !== "smartmeter")
      );
    }
  );

  it.each(["at-AT", "en"])(
    "recognises the unusual ground in %s",
    (language) => {
      const options = funnelOptions(
        language,
        "interested-montageuntergrund"
      ).filter(Boolean);
      const special = options[options.length - 1];
      expect(
        submitScopeOf(answer("interested-products-dachtyp", [special]))
          .specialGround
      ).toBe(true);
    }
  );
});
