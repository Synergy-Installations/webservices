import { describe, expect, it } from "vitest";
import { UNSURE } from "@com.synergy/frontend-backend-dashboard/adviser/questions";
import type { OpenGoals } from "@com.synergy/frontend-backend-dashboard/adviser/topics";
import {
  type AdviserState,
  caseOf,
  firstOpenStep,
  NEW_STATE,
  parseState,
  stepAfter,
  stepBefore,
  stepsOf,
  withAnswer,
  withTopic,
} from "../state";

const ALL: OpenGoals = ["heat-pump", "storage", "renovation", "tariff", "pv"];

const start = (
  topic: NonNullable<AdviserState["topic"]>,
  open = ALL
): AdviserState => withTopic({ ...NEW_STATE, building: "house" }, topic, open);

describe("steps of the Berater", () => {
  it("goes straight to the questions if the topic says it all", () => {
    const state = start("storage");
    expect(stepsOf(state, ALL)).toEqual([
      "start",
      "pvKwp",
      "pvAge",
      "powerUse",
      "daytime",
      "result",
    ]);
    expect(stepAfter(state, ALL)).toBe("pvKwp");
  });

  it("asks once more for an open topic", () => {
    const state = start("costs");
    expect(stepAfter(state, ALL)).toBe("path");
    const chosen = { ...state, goal: "tariff" as const, step: "path" as const };
    expect(stepAfter(chosen, ALL)).toBe("powerUse");
    // With one way only there is nothing to ask.
    expect(start("costs", ["tariff"]).goal).toBe("tariff");
  });

  it("does not pass a question without a valid answer", () => {
    const state = { ...start("storage"), step: "pvKwp" as const };
    expect(stepAfter(state, ALL)).toBe("pvKwp");
    expect(stepAfter({ ...state, answers: { pvKwp: 0 } }, ALL)).toBe("pvKwp");
    expect(stepAfter({ ...state, answers: { pvKwp: UNSURE } }, ALL)).toBe(
      "pvAge"
    );
  });

  it("goes back without losing an answer", () => {
    const state: AdviserState = {
      ...start("storage"),
      answers: { pvKwp: 6 },
      step: "pvAge",
    };
    const back = { ...state, step: stepBefore(state, ALL) };
    expect(back.step).toBe("pvKwp");
    expect(back.answers).toEqual({ pvKwp: 6 });
    expect(withTopic(back, "heating", ALL).answers).toEqual({ pvKwp: 6 });
  });

  it("does not carry the yearly use over to another fuel", () => {
    const gas = {
      ...start("heating"),
      answers: { heating: "gas", fuelUse: 9 },
    };
    expect(withAnswer(gas, "livingArea", 120).answers.fuelUse).toBe(9);
    expect(withAnswer(gas, "heating", "oil").answers).toEqual({
      heating: "oil",
    });
  });

  it("leads a business to people instead of questions", () => {
    const state = { ...start("heating"), building: "business" as const };
    expect(stepAfter(state, ALL)).toBe("result");
    expect(caseOf(state)).toMatchObject({ product: "heat-pump", answers: {} });
  });
});

describe("after a reload", () => {
  const finished: AdviserState = {
    ...start("costs"),
    goal: "tariff",
    answers: { powerUse: 4000, shiftable: "big", smartMeter: UNSURE },
    step: "contact",
    details: true,
  };

  it("continues where it was, with the result instead of the form", () => {
    const stored = JSON.parse(JSON.stringify(finished));
    expect(parseState(stored, ALL)).toEqual({ ...finished, step: "result" });
  });

  it("goes back to the first gap", () => {
    const answers = { powerUse: 4000 };
    expect(parseState({ ...finished, answers }, ALL).step).toBe("shiftable");
  });

  it("starts again if the topic is switched off", () => {
    const state = parseState(finished, ["heat-pump"]);
    expect(state).toMatchObject({ topic: null, goal: null, step: "start" });
    expect(firstOpenStep(state, ["heat-pump"])).toBe("start");
  });

  it("copes with rubbish", () => {
    expect(parseState(null, ALL)).toEqual(NEW_STATE);
    expect(parseState({ step: "toString", answers: 7 }, ALL)).toEqual(
      NEW_STATE
    );
  });
});
