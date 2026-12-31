import { describe, expect, it } from "vitest";
import {
  couponProblem,
  couponText,
  discountOf,
  parseCoupon,
  readCouponCode,
} from "../coupons";
import {
  changeTiming,
  isOfferedTo,
  parseChoice,
  parsePlan,
  type Plan,
  priceOf,
} from "../plans";
import {
  GIGABYTE,
  roomLevel,
  roomText,
  tooMuchFor,
  usedPercent,
} from "../rooms";

// Invented, round numbers.
const TYPED = {
  name: " Probe ",
  description: "Zum Testen",
  points: ["Erstens", "", "Zweitens"],
  monthCents: "100",
  yearCents: 100_000,
  personMonthCents: "10,00",
  personYearCents: "",
  trialDays: "14",
  limits: { users: 3, projects: "", storage: "5", ownDomain: true },
  features: ["offers", "gibtEsNicht", "offers"],
  kinds: ["business", "operator"],
  visible: true,
  order: 2,
};
const PLAN: Plan = {
  ...(parsePlan(TYPED) as { value: Plan }).value,
  id: "a".repeat(24),
  retired: false,
};

describe("parsePlan", () => {
  it("reads what the operator typed", () => {
    expect(parsePlan(TYPED)).toEqual({
      value: {
        name: "Probe",
        description: "Zum Testen",
        points: ["Erstens", "Zweitens"],
        monthCents: 10_000,
        yearCents: 100_000,
        personMonthCents: 1_000,
        personYearCents: null,
        trialDays: 14,
        limits: {
          users: 3,
          projects: null,
          storage: 5,
          questionnaires: null,
          assistant: null,
          ownDomain: true,
          singleSignOn: false,
        },
        features: ["offers"],
        kinds: ["business"],
        visible: true,
        order: 2,
      },
    });
  });

  it("names every field that is wrong", () => {
    const parsed = parsePlan({
      monthCents: "viel",
      limits: { users: -1, storage: 1.5 },
      trialDays: 1000,
    });
    expect(Object.keys("errors" in parsed ? parsed.errors : {}).sort()).toEqual(
      [
        "kinds",
        "limits.storage",
        "limits.users",
        "monthCents",
        "name",
        "trialDays",
      ]
    );
    expect(parsePlan(null)).toHaveProperty("errors.monthCents");
  });
});

describe("prices", () => {
  it("adds up the plan and the additional persons", () => {
    expect(priceOf(PLAN, { interval: "month", persons: 2 })).toEqual({
      baseCents: 10_000,
      personCents: 1_000,
      persons: 2,
      netCents: 12_000,
    });
    expect(priceOf(PLAN, { interval: "year", persons: 0 })?.netCents).toBe(
      100_000
    );
    expect(priceOf(PLAN, { interval: "year", persons: 1 })).toBeNull();
    expect(
      priceOf({ ...PLAN, monthCents: null }, { interval: "month", persons: 0 })
    ).toBeNull();
  });

  it("reads a choice only if it is one", () => {
    const planId = PLAN.id;
    expect(parseChoice({ planId, interval: "month" })?.persons).toBe(0);
    for (const wrong of [
      null,
      { planId, interval: "week" },
      { planId, interval: "month", persons: -1 },
      { planId, interval: "month", persons: 1.5 },
      { planId: 1, interval: "month" },
    ]) {
      expect(parseChoice(wrong)).toBeNull();
    }
  });

  it("offers a plan only to those it is for", () => {
    expect(isOfferedTo(PLAN, "business")).toBe(true);
    expect(isOfferedTo(PLAN, "subcontractor")).toBe(false);
    expect(isOfferedTo({ ...PLAN, visible: false }, "business")).toBe(false);
    expect(isOfferedTo({ ...PLAN, retired: true }, "business")).toBe(false);
  });

  it("charges more at once and less later", () => {
    const month = (netCents: number) => ({
      interval: "month" as const,
      netCents,
    });
    const year = (netCents: number) => ({
      interval: "year" as const,
      netCents,
    });
    expect(changeTiming(month(100), month(200), false)).toBe("now");
    expect(changeTiming(month(200), month(100), false)).toBe("periodEnd");
    expect(changeTiming(month(200), year(100), false)).toBe("now");
    expect(changeTiming(year(100), month(200), false)).toBe("periodEnd");
    expect(changeTiming(month(200), month(100), true)).toBe("now");
  });
});

describe("coupons", () => {
  it("reads codes the way people type them", () => {
    expect(readCouponCode(" start-10 ")).toBe("START-10");
    expect(readCouponCode(5)).toBe("");
    expect(parseCoupon({ code: "ä b", percent: 10 })).toHaveProperty(
      "errors.code"
    );
  });

  it("wants a percentage or an amount, not both", () => {
    expect(
      parseCoupon({ code: "START", percent: 10, months: 3 })
    ).toHaveProperty("value.percent", 10);
    expect(parseCoupon({ code: "START" })).toHaveProperty("errors");
    expect(
      parseCoupon({ code: "START", percent: 10, cents: 100 })
    ).toHaveProperty("errors");
    expect(parseCoupon({ code: "START", percent: 101 })).toHaveProperty(
      "errors"
    );
  });

  it("says why a code does not count", () => {
    const coupon = {
      lastDay: "2027-01-31",
      mostUses: 2,
      used: 1,
      retired: false,
    };
    expect(couponProblem(coupon, "2027-01-31")).toBeNull();
    expect(couponProblem(coupon, "2027-02-01")).toMatch(/abgelaufen/);
    expect(couponProblem({ ...coupon, used: 2 }, "2027-01-01")).toMatch(
      /aufgebraucht/
    );
    expect(couponProblem({ ...coupon, retired: true }, "2027-01-01")).toMatch(
      /gibt es nicht/
    );
    expect(couponProblem(null, "2027-01-01")).toMatch(/gibt es nicht/);
  });

  it("never takes off more than there is", () => {
    expect(discountOf(10_000, { percent: 25, cents: null })).toBe(2_500);
    expect(discountOf(1_000, { percent: null, cents: 5_000 })).toBe(1_000);
    expect(couponText({ percent: 12.5, cents: null, months: 3 })).toBe(
      "12,5 % weniger für 3 Monate"
    );
    expect(couponText({ percent: null, cents: 1_000, months: null })).toMatch(
      /^10,00.€ weniger auf Dauer$/
    );
  });
});

describe("rooms", () => {
  it("warns from the percentage of the operator on", () => {
    expect(usedPercent({ used: 5, most: null })).toBeNull();
    expect(usedPercent({ used: 999, most: 1000 })).toBe(99);
    expect(roomLevel({ used: 7, most: 10 }, 80)).toBe("ok");
    expect(roomLevel({ used: 8, most: 10 }, 80)).toBe("soon");
    expect(roomLevel({ used: 10, most: 10 }, 80)).toBe("full");
    expect(roomLevel({ used: 0, most: 0 }, 80)).toBe("full");
    expect(roomLevel({ used: 10, most: null }, 80)).toBe("ok");
  });

  it("writes amounts so that people understand them", () => {
    expect(roomText("storage", 1.25 * GIGABYTE)).toBe("1,3 GB");
    expect(roomText("storage", 1000)).toBe("unter 0,1 GB");
    expect(roomText("assistant", 4.5)).toBe("4,50 Dollar");
    expect(roomText("users", 1200)).toBe("1200");
  });

  it("finds what does not fit any more", () => {
    const limits = {
      users: 2,
      projects: null,
      storage: GIGABYTE,
      questionnaires: 0,
      assistant: null,
    };
    expect(
      tooMuchFor(
        [
          { room: "users", used: 3, most: null },
          { room: "projects", used: 50, most: null },
          { room: "storage", used: GIGABYTE, most: null },
        ],
        limits
      )
    ).toEqual([{ room: "users", used: 3, most: 2 }]);
  });
});
