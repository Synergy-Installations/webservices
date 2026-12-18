import { describe, it, expect } from "vitest";
import {
  attachCurrentSteps,
  clearCurrentStepChange,
  currentStepIdsOf,
  isStepOfSubmit,
} from "../currentStep";

const SUBMIT_A = "64b7f0c2a1b2c3d4e5f60701";
const SUBMIT_B = "64b7f0c2a1b2c3d4e5f60702";
const STEP_1 = "64b7f0c2a1b2c3d4e5f60711";
const STEP_2 = "64b7f0c2a1b2c3d4e5f60712";
const STEP_GONE = "64b7f0c2a1b2c3d4e5f60719";

const oid = (id: string) => ({ toString: () => id });

describe("isStepOfSubmit", () => {
  it("only a step of this very Anfrage can be its current step", () => {
    expect(isStepOfSubmit({ submitId: oid(SUBMIT_A) }, SUBMIT_A)).toBe(true);
    expect(isStepOfSubmit({ submitId: SUBMIT_B }, SUBMIT_A)).toBe(false);
    expect(isStepOfSubmit(null, SUBMIT_A)).toBe(false);
    expect(isStepOfSubmit({}, SUBMIT_A)).toBe(false);
    expect(isStepOfSubmit({ submitId: SUBMIT_A }, "kaputt")).toBe(false);
  });
});

describe("currentStepIdsOf", () => {
  it("each id once, for one query", () => {
    expect(
      currentStepIdsOf([
        { currentStepId: STEP_1 },
        { currentStepId: oid(STEP_1) },
        { currentStepId: null },
        {},
        { currentStepId: STEP_2 },
      ])
    ).toEqual([STEP_1, STEP_2]);
  });
});

describe("attachCurrentSteps", () => {
  const steps = [
    {
      _id: oid(STEP_1),
      submitId: oid(SUBMIT_A),
      title: " Montage ",
      status: { message: "läuft", color: "orange" },
    },
    { _id: STEP_2, submitId: SUBMIT_A, title: "", status: null },
  ];

  it("adds title and badge of the current step", () => {
    const [submit] = attachCurrentSteps(
      [{ _id: SUBMIT_A, currentStepId: STEP_1, title: "Dach" }],
      steps
    );
    expect(submit).toEqual({
      _id: SUBMIT_A,
      currentStepId: STEP_1,
      title: "Dach",
      currentStep: {
        _id: STEP_1,
        title: "Montage",
        status: { message: "läuft", color: "orange" },
      },
    });
  });

  it("a step without title still shows something", () => {
    const [submit] = attachCurrentSteps(
      [{ _id: SUBMIT_A, currentStepId: STEP_2 }],
      steps
    );
    expect(submit.currentStep?.title).toBe("Schritt ohne Titel");
  });

  it("no current step if none is set, the step is gone or belongs elsewhere", () => {
    const result = attachCurrentSteps(
      [
        { _id: SUBMIT_A },
        { _id: SUBMIT_A, currentStepId: STEP_GONE },
        { _id: SUBMIT_B, currentStepId: STEP_1 },
      ],
      steps
    );
    expect(result.map((submit) => submit.currentStep)).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe("clearCurrentStepChange", () => {
  it("deleting the current step clears the field, only for that step", () => {
    expect(clearCurrentStepChange(oid(SUBMIT_A), STEP_1)).toEqual({
      filter: { _id: SUBMIT_A, currentStepId: STEP_1 },
      update: { currentStepId: null },
    });
  });

  it("broken ids change nothing", () => {
    expect(clearCurrentStepChange("kaputt", STEP_1)).toBeNull();
    expect(clearCurrentStepChange(SUBMIT_A, undefined)).toBeNull();
  });
});
