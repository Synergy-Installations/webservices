import { describe, expect, it } from "vitest";
import {
  CONFIGURATORS,
  configuratorOfSource,
  configuratorPayloadsOf,
  isSubmitSource,
} from "../../submits/submitSources";
import {
  buildStepTemplate,
  STEP_KEYS,
  STEP_TITLES,
} from "../../templates/stepTemplates";
import {
  submitScopeOf,
  templateStepsForNewSubmit,
} from "../../templates/templateMatching";
import { UNSURE } from "../questions";
import { parseAdviserRequest, ratesFrom } from "../result";
import { ADVISER_TASKS } from "../steps";
import { attachAdviserRequest, withoutAdviserQuestion } from "../submitForm";
import { ADVISER_PRODUCTS } from "../topics";

const request = parseAdviserRequest({
  version: 1,
  topic: "storage",
  building: "house",
  product: "storage",
  answers: { pvKwp: 8, pvAge: "new", powerUse: 4000, daytime: UNSURE },
  rates: ratesFrom(null, null),
});
if (!request) throw new Error("No valid request");

const questionnaire = (): Record<string, unknown> => ({
  "question-1": { title: "Kontakt", form: {} },
});

describe("an Anfrage from the Berater", () => {
  it("keeps the checked result under its own source", () => {
    const data = questionnaire();
    attachAdviserRequest(data, request);
    expect(configuratorPayloadsOf(JSON.parse(JSON.stringify(data)))).toEqual([
      { kind: "adviser-storage", payload: request },
    ]);
    expect(withoutAdviserQuestion(data)).toEqual(questionnaire());
  });

  it("has a source of its own for every product", () => {
    for (const product of ADVISER_PRODUCTS) {
      const source = `adviser-${product}` as const;
      expect(isSubmitSource(source)).toBe(true);
      expect(configuratorOfSource(source)).toBe(source);
      expect(CONFIGURATORS[source].label).toContain("Energieberater");
    }
  });

  it("ignores a result under the form of another product", () => {
    expect(CONFIGURATORS["adviser-tariff"].parse(request)).toBeNull();
  });

  it("gets the steps of its product", () => {
    const data = questionnaire();
    attachAdviserRequest(data, request);
    const steps = templateStepsForNewSubmit({ data });
    expect(steps.map(({ key }) => key)).toEqual(
      STEP_KEYS.filter((key) => key in ADVISER_TASKS.storage)
    );
    expect(steps.find(({ key }) => key === "besichtigung")).toMatchObject({
      title: STEP_TITLES.besichtigung,
      tasks: ADVISER_TASKS.storage.besichtigung,
    });
    // The other steps can still be ticked, with tasks of their own.
    const template = buildStepTemplate(submitScopeOf({ data }));
    expect(template).toHaveLength(STEP_KEYS.length);
    expect(template.every(({ tasks }) => tasks.length > 0)).toBe(true);
  });

  it("changes nothing for any other Anfrage", () => {
    expect(submitScopeOf({ data: questionnaire() })).not.toHaveProperty(
      "advice"
    );
  });
});
