import { describe, expect, it } from "vitest";
import type { Plan } from "../plans";
import { kindsToChoose, pricingOf, yearlySaving } from "../pricing";

const plan = (over: Partial<Plan> = {}): Plan => ({
  id: "klein",
  retired: false,
  name: "Klein",
  description: "",
  points: [],
  monthCents: 1_000,
  yearCents: 10_000,
  personMonthCents: null,
  personYearCents: null,
  trialDays: 0,
  limits: {
    users: 3,
    projects: null,
    storage: 10,
    questionnaires: null,
    assistant: null,
    ownDomain: false,
    singleSignOn: false,
  },
  features: null,
  kinds: ["subcontractor", "business"],
  visible: true,
  order: 1,
  ...over,
});
const SIGN_UP = { canSignUp: true, daysWithoutPlan: 14 };
const idsOf = (plans: Plan[]) =>
  pricingOf(plans, SIGN_UP)?.plans.map(({ id }) => id);

describe("whether there is a page with prices", () => {
  it("not without a plan that costs something", () => {
    expect(pricingOf([], SIGN_UP)).toBeNull();
    const free = plan({ monthCents: 0, yearCents: null });
    expect(pricingOf([free], SIGN_UP)).toBeNull();
    expect(pricingOf([plan({ visible: false })], SIGN_UP)).toBeNull();
    expect(pricingOf([plan({ retired: true })], SIGN_UP)).toBeNull();
  });

  it("only with what is offered, a free one next to the others", () => {
    expect(
      idsOf([
        plan({ id: "frei", monthCents: 0, yearCents: null }),
        plan(),
        plan({ id: "alt", retired: true }),
        plan({ id: "entwurf", visible: false }),
      ])
    ).toEqual(["frei", "klein"]);
  });

  it("nothing goes out that is for the server", () => {
    const stored = { ...plan(), prices: [{ priceId: "geheim" }] } as Plan;
    const pricing = pricingOf([stored], SIGN_UP);
    expect(JSON.stringify(pricing)).not.toContain("geheim");
    expect(Object.keys(pricing!.plans[0])).not.toContain("visible");
  });
});

describe("the comparison", () => {
  it("names functions that only some plans have", () => {
    const pricing = pricingOf(
      [
        plan({ features: ["stepTasks"] }),
        plan({ id: "gross", features: ["stepTasks", "offers"] }),
      ],
      SIGN_UP
    );
    expect(pricing?.differences).toEqual([
      { key: "offers", name: "Angebote", planIds: ["gross"] },
    ]);
  });

  it("a plan with everything has it, but nothing about the platform", () => {
    const { differences } = pricingOf(
      [plan({ features: [] }), plan({ id: "alles" })],
      SIGN_UP
    )!;
    expect(differences.every(({ planIds }) => planIds[0] === "alles")).toBe(
      true
    );
    const keys = differences.map(({ key }) => key);
    expect(keys).toContain("offers");
    // The operator switches these, and safety is in every plan.
    for (const key of ["companies", "subscriptions", "pricingPage"]) {
      expect(keys).not.toContain(key);
    }
  });
});

describe("what is said about a price", () => {
  it("what a year saves, if it does", () => {
    expect(yearlySaving(plan())).toBe(2_000);
    expect(yearlySaving(plan({ yearCents: 12_000 }))).toBeNull();
    expect(yearlySaving(plan({ yearCents: null }))).toBeNull();
    expect(yearlySaving(plan({ monthCents: null }))).toBeNull();
  });

  it("asks which company it is only if that makes a difference", () => {
    const own = plan({ kinds: ["business"] });
    expect(kindsToChoose([plan(), plan()])).toEqual([]);
    expect(kindsToChoose([own])).toEqual([]);
    expect(kindsToChoose([plan(), own])).toEqual(["subcontractor", "business"]);
  });
});
