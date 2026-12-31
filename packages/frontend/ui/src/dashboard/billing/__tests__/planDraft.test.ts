import { describe, expect, it } from "vitest";
import {
  parsePlan,
  type Plan,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { hasNewPrice, planBodyOf, planDraftOf } from "../planDraft";

const PLAN: Plan = {
  id: "a",
  retired: false,
  name: "Mittel",
  description: "Für den Anfang",
  points: ["Eins", "Zwei"],
  monthCents: 10_050,
  yearCents: null,
  personMonthCents: 1_000,
  personYearCents: null,
  trialDays: 14,
  limits: {
    users: 5,
    projects: null,
    storage: 10,
    questionnaires: 0,
    assistant: null,
    ownDomain: true,
    singleSignOn: false,
  },
  features: ["offers"],
  kinds: ["business"],
  visible: true,
  order: 2,
};

describe("a plan as it is typed", () => {
  it("comes back unchanged", () => {
    const { id: _id, retired: _retired, ...input } = PLAN;
    expect(parsePlan(planBodyOf(planDraftOf(PLAN)))).toEqual({ value: input });
  });

  it("starts empty and hidden, and needs a name and a price", () => {
    const draft = planDraftOf(null);
    expect(draft.visible).toBe(false);
    const parsed = parsePlan(planBodyOf(draft));
    expect("errors" in parsed && Object.keys(parsed.errors)).toEqual([
      "name",
      "monthCents",
    ]);
  });

  it("knows a new price", () => {
    expect(hasNewPrice(PLAN, { ...PLAN, name: "Anders" })).toBe(false);
    expect(hasNewPrice(PLAN, { ...PLAN, monthCents: 20_000 })).toBe(true);
  });
});
