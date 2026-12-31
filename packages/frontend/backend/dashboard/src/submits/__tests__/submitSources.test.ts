import { describe, expect, it } from "vitest";
import { PV_PLAN_FORM } from "../../pvConfigurator/answers";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  parsePvPlan,
} from "../../pvConfigurator/plan";
import {
  configuratorFormUids,
  configuratorOfSource,
  configuratorPayloadsOf,
  findConfiguratorForm,
  storeConfiguratorPayload,
  submitSourceLabel,
  submitSourceOf,
} from "../submitSources";

const plan = parsePvPlan({
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas: [{ ...newPvArea("area-1"), areaM2: 60 }],
})!;

const questionnaire = (selected: Record<string, unknown> = {}) => ({
  q1: {
    uid: "q1",
    form: {
      f1: { uid: "submit-form-name", selected: { inputValue: "Eva" } },
    },
  },
  q2: {
    uid: "q2",
    form: {
      f2: { uid: PV_PLAN_FORM, type: "pv-configurator", selected },
    },
  },
});

describe("submitSourceOf", () => {
  it("reads the stored source", () => {
    expect(submitSourceOf({ source: "pv-configurator" })).toBe(
      "pv-configurator"
    );
    expect(submitSourceOf({ source: "manual" })).toBe("manual");
  });

  it("derives it for old Anfragen", () => {
    expect(submitSourceOf({ manual: { source: "whatsapp" } })).toBe("manual");
    expect(submitSourceOf({ data: {} })).toBe("funnel");
    expect(submitSourceOf(undefined)).toBe("funnel");
  });

  it("ignores an unknown source", () => {
    expect(submitSourceOf({ source: "something-else" })).toBe("funnel");
  });
});

describe("submitSourceLabel", () => {
  it("names an own questionnaire by its name", () => {
    const source = "questionnaire";
    expect(
      submitSourceLabel({ source, questionnaire: { name: "Besichtigung" } })
    ).toBe("Besichtigung");
    expect(submitSourceLabel({ source, questionnaire: { name: " " } })).toBe(
      submitSourceLabel({ source })
    );
    expect(
      submitSourceLabel({ source: "manual", questionnaire: { name: "X" } })
    ).toBe(submitSourceLabel({ source: "manual" }));
  });
});

describe("configurators", () => {
  it("knows the PV-Konfigurator's form and source", () => {
    expect(configuratorFormUids()).toContain(PV_PLAN_FORM);
    expect(configuratorOfSource("pv-configurator")).toBe("pv");
    expect(configuratorOfSource("funnel")).toBeNull();
  });

  it("finds a valid plan in the questionnaire", () => {
    expect(configuratorPayloadsOf(questionnaire({ pvPlan: plan }))).toEqual([
      { kind: "pv", payload: plan },
    ]);
  });

  it("finds it in a questionnaire read from the database (Maps)", () => {
    const data = new Map([
      [
        "q2",
        {
          form: new Map([
            ["f2", { uid: PV_PLAN_FORM, selected: { pvPlan: plan } }],
          ]),
        },
      ],
    ]);
    expect(configuratorPayloadsOf(data)).toEqual([
      { kind: "pv", payload: plan },
    ]);
  });

  it("ignores a missing or broken plan", () => {
    expect(configuratorPayloadsOf(questionnaire())).toEqual([]);
    expect(
      configuratorPayloadsOf(questionnaire({ pvPlan: { version: 2 } }))
    ).toEqual([]);
    expect(configuratorPayloadsOf(undefined)).toEqual([]);
  });
});

describe("storeConfiguratorPayload", () => {
  it("replaces what the browser sent with the checked plan", () => {
    const data = questionnaire({
      pvPlan: { forged: true },
      questionTitle: "PV",
    });
    expect(storeConfiguratorPayload(data, "pv", plan)).toBe(true);
    expect(findConfiguratorForm(data, "pv")?.selected).toEqual({
      pvPlan: plan,
      questionTitle: "PV",
    });
  });

  it("is false without the form", () => {
    expect(storeConfiguratorPayload({ q1: { form: {} } }, "pv", plan)).toBe(
      false
    );
  });
});
