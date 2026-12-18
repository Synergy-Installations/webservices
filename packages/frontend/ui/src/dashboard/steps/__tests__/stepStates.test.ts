import { describe, it, expect } from "vitest";
import {
  advanceTarget,
  foldedDoneSteps,
  foldLabel,
  offersAddStep,
  stepNeighbours,
  stepStates,
} from "../stepStates";

const steps = ["a", "b", "c", "d"].map((_id) => ({ _id }));

describe("stepStates", () => {
  it("counts the steps before the current one as done, the rest as open", () => {
    expect(stepStates(steps, "c")).toEqual(["done", "done", "current", "open"]);
    expect(stepStates(steps, "a")).toEqual(["current", "open", "open", "open"]);
  });

  it("knows nothing without a current step in the list", () => {
    expect(stepStates(steps, null)).toEqual([null, null, null, null]);
    expect(stepStates(steps, "hidden")).toEqual([null, null, null, null]);
  });
});

describe("folding done steps", () => {
  it("starts at three", () => {
    expect(foldedDoneSteps(stepStates(steps, "c"))).toBe(0);
    expect(foldedDoneSteps(stepStates(steps, "d"))).toBe(3);
    expect(foldedDoneSteps(stepStates(steps, null))).toBe(0);
  });

  it("says what the button does", () => {
    expect(foldLabel(5, false)).toBe("5 erledigte Schritte anzeigen");
    expect(foldLabel(5, true)).toBe("Erledigte Schritte ausblenden");
  });
});

describe("stepNeighbours", () => {
  it("gives the step before and after", () => {
    expect(stepNeighbours(steps, "b")).toEqual({
      previous: { _id: "a" },
      next: { _id: "c" },
    });
  });

  it("has nothing beyond the ends or for an unknown step", () => {
    expect(stepNeighbours(steps, "a").previous).toBeNull();
    expect(stepNeighbours(steps, "d").next).toBeNull();
    expect(stepNeighbours(steps, "x")).toEqual({ previous: null, next: null });
  });
});

describe("advanceTarget", () => {
  const office = { steps, maySetStep: true, seesAllSteps: true };

  it("leads to the step after the current one", () => {
    expect(advanceTarget({ ...office, currentStepId: "b" })).toEqual({
      _id: "c",
    });
  });

  it("is not offered after the last step or without a current one", () => {
    expect(advanceTarget({ ...office, currentStepId: "d" })).toBeNull();
    expect(advanceTarget({ ...office, currentStepId: null })).toBeNull();
  });

  it("is not offered without the right or with only part of the steps", () => {
    expect(
      advanceTarget({ ...office, currentStepId: "b", maySetStep: false })
    ).toBeNull();
    expect(
      advanceTarget({ ...office, currentStepId: "b", seesAllSteps: false })
    ).toBeNull();
  });
});

describe("offersAddStep", () => {
  const member = {
    mayEdit: true,
    isCustomer: false,
    mayWriteAllSteps: false,
    mayCreateProjects: false,
  };

  it("is offered to members who may write", () => {
    expect(offersAddStep(member)).toBe(true);
    expect(offersAddStep({ ...member, mayEdit: false })).toBe(false);
  });

  it("is not offered to the customer who sent the Anfrage", () => {
    expect(offersAddStep({ ...member, isCustomer: true })).toBe(false);
  });

  it("stays for staff, also in an Anfrage with their own e-mail", () => {
    const own = { ...member, isCustomer: true };
    expect(offersAddStep({ ...own, mayCreateProjects: true })).toBe(true);
    expect(offersAddStep({ ...own, mayWriteAllSteps: true })).toBe(true);
  });
});
