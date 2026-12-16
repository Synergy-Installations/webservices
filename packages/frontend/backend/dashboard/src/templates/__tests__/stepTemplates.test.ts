import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { STEP_TEMPLATES, TEMPLATE_SERVICES } from "../stepTemplates";
import {
  normalizeLabel,
  planTemplateSteps,
  templateServiceKeysOf,
} from "../templateMatching";

/** The list is edited by hand: these checks catch slips before they ship. */
describe("STEP_TEMPLATES", () => {
  it("every template has a stable, unique id", () => {
    const ids = STEP_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("every template has a title and steps, each title once", () => {
    for (const template of STEP_TEMPLATES) {
      expect(template.title.trim()).not.toBe("");
      expect(template.steps.length).toBeGreaterThan(0);
      const titles = template.steps.map((step) => normalizeLabel(step.title));
      expect(titles.every(Boolean)).toBe(true);
      expect(new Set(titles).size).toBe(titles.length);
      for (const step of template.steps) {
        // Step titles are cut at 300 characters when saved.
        expect(step.title.length).toBeLessThanOrEqual(300);
        const tasks = (step.tasks ?? []).map(normalizeLabel);
        expect(tasks.every(Boolean)).toBe(true);
        expect(new Set(tasks).size).toBe(tasks.length);
      }
    }
  });

  it("a new Anfrage starts with the same step in every template", () => {
    // It becomes the status of the Anfrage, so new ones stay together.
    const first = STEP_TEMPLATES.map((template) => template.steps[0].title);
    expect(new Set(first).size).toBe(1);
  });

  it("names only known services and has at most one default", () => {
    for (const template of STEP_TEMPLATES) {
      for (const key of template.services) {
        expect(Object.keys(TEMPLATE_SERVICES)).toContain(key);
      }
    }
    expect(
      STEP_TEMPLATES.filter((template) => template.isDefault).length
    ).toBeLessThanOrEqual(1);
  });

  it("no two templates are for the same services", () => {
    const keys = STEP_TEMPLATES.map((template) =>
      [...template.services].sort().join("+")
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("any two can be added one after the other without doubled steps", () => {
    for (const first of STEP_TEMPLATES) {
      for (const second of STEP_TEMPLATES) {
        const steps = planTemplateSteps([first], []);
        steps.push(...planTemplateSteps([second], steps));
        const titles = steps.map((step) => normalizeLabel(step.title));
        expect(new Set(titles).size).toBe(titles.length);
        expect(titles).toEqual(
          expect.arrayContaining(
            [...first.steps, ...second.steps].map((step) =>
              normalizeLabel(step.title)
            )
          )
        );
      }
    }
  });
});

describe("TEMPLATE_SERVICES", () => {
  it("each option title means one service only", () => {
    const aliases = Object.values(TEMPLATE_SERVICES).flatMap((service) =>
      service.aliases.map(normalizeLabel)
    );
    expect(new Set(aliases).size).toBe(aliases.length);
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

  it.each(["at-AT", "en"])(
    "recognises the components of the funnel in %s",
    (language) => {
      const [panels, , storage, , , wallbox] = funnelOptions(
        language,
        "interested-products-komponenten"
      );
      const keysOf = (title: string) =>
        templateServiceKeysOf({
          data: {
            q: { form: { f: { selected: { selectedOptions: [title] } } } },
          },
        });
      expect(keysOf(panels)).toEqual(["pv"]);
      expect(keysOf(storage)).toEqual(["speicher"]);
      expect(keysOf(wallbox)).toEqual(["wallbox"]);

      const [modules, , , storageInterface] = funnelOptions(
        language,
        "interested-products-schnittstellen"
      );
      expect(keysOf(modules)).toEqual(["pv"]);
      expect(keysOf(storageInterface)).toEqual(["speicher"]);
    }
  );
});
