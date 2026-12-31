import { describe, expect, it } from "vitest";
import { ADVISER_TASKS } from "../../adviser/steps";
import { CLASSIC_TEMPLATE } from "../classicTemplate";
import {
  buildStepTemplate,
  EMPTY_SCOPE,
  STANDARD_TEMPLATE,
} from "../stepTemplates";

const scope = { ...EMPTY_SCOPE, advice: "heat-pump" as const };

describe("steps of an Anfrage from the Berater", () => {
  it("proposes the steps of the product with its own tasks", () => {
    const tasks = ADVISER_TASKS["heat-pump"];
    for (const step of buildStepTemplate(scope)) {
      const own = (tasks as Record<string, string[]>)[step.key];
      expect(step.proposed).toBe(!!own);
      if (own) expect(step.tasks).toEqual(own);
    }
  });

  it("asks for no photo of a task that is not there", () => {
    for (const step of buildStepTemplate(scope)) {
      expect(step.tasks).toEqual(expect.arrayContaining(step.photoTasks));
    }
  });

  it("keeps the titles the office has given", () => {
    const template = {
      ...STANDARD_TEMPLATE,
      steps: STANDARD_TEMPLATE.steps.map((step) =>
        step.key === "besichtigung"
          ? { ...step, title: "Vor-Ort-Termin" }
          : step
      ),
    };
    const step = buildStepTemplate(scope, template).find(
      ({ key }) => key === "besichtigung"
    );
    expect(step?.title).toBe("Vor-Ort-Termin");
    expect(step?.proposed).toBe(true);
  });

  it("leaves a Vorlage with other steps as it is", () => {
    expect(buildStepTemplate(scope, CLASSIC_TEMPLATE)).toEqual(
      buildStepTemplate(EMPTY_SCOPE, CLASSIC_TEMPLATE)
    );
  });
});
