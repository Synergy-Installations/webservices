import { describe, expect, it } from "vitest";
import { hasProvenance } from "../../platform/provenance";
import { demandPerArea } from "../heatPump";
import { STANDARD_PRICES } from "../prices";
import {
  type AdviserAnswers,
  type AdviserCase,
  nextQuestion,
  parseAdviserCase,
  questionsFor,
  UNSURE,
} from "../questions";
import {
  type Estimate,
  estimateFor,
  parseAdviserRequest,
  ratesFrom,
  requestOf,
} from "../result";
import { tariffAdvantage } from "../tariff";
import {
  ADVISER_PRODUCTS,
  type AdviserBuilding,
  type AdviserProduct,
  goalsOf,
  openTopics,
} from "../topics";

const RATES = ratesFrom(null, null);

/** A case in which every question got the given answer or „Weiß ich nicht“. */
function caseOf(
  product: AdviserProduct,
  given: AdviserAnswers = {},
  building: AdviserBuilding = "house"
): AdviserCase {
  const answers = { ...given };
  for (;;) {
    const next = nextQuestion(product, building, answers);
    if (!next) break;
    answers[next] = UNSURE;
  }
  const parsed = parseAdviserCase({
    version: 1,
    topic: "unsure",
    building,
    product,
    answers,
  });
  if (!parsed) throw new Error("No valid case");
  return parsed;
}

function estimate(...input: Parameters<typeof caseOf>): Estimate {
  const result = estimateFor(caseOf(...input), RATES);
  if ("reason" in result) throw new Error(result.reason);
  return result;
}

const rangeOf = (result: Estimate, key: string) =>
  result.figures.find((entry) => entry.key === key)?.range;

describe("topics", () => {
  it("offers only what is switched on", () => {
    expect(openTopics([])).toEqual([]);
    expect(openTopics(["storage"])).toEqual(["costs", "storage"]);
    expect(goalsOf("costs", ["storage", "pv"])).toEqual(["storage", "pv"]);
  });

  it("never offers more than three ways to go on", () => {
    const all = [...ADVISER_PRODUCTS, "pv", "contact"] as const;
    for (const topic of openTopics(all)) {
      expect(goalsOf(topic, all).length).toBeLessThanOrEqual(3);
    }
  });
});

describe("every product", () => {
  it.each(ADVISER_PRODUCTS)(
    "%s gives a result if the visitor knows nothing",
    (product) => {
      const result = estimate(product);
      for (const { range } of result.figures) {
        expect(range.from).toBeLessThan(range.to);
      }
      // No number without its basis, and each basis only once.
      for (const bases of [
        result.bases,
        ...result.figures.map((entry) => entry.bases),
      ]) {
        if (bases !== result.bases) expect(bases.length).toBeGreaterThan(0);
        expect(bases.every(hasProvenance)).toBe(true);
        const keys = bases.map(({ key }) => key);
        expect(new Set(keys).size).toBe(keys.length);
      }
    }
  );

  it.each([
    ["heat-pump", "house", { special: "monument" }, "monument"],
    ["renovation", "house", { special: "damage" }, "damage"],
    ["heat-pump", "apartments", {}, "apartments"],
    ["tariff", "business", {}, "business"],
    ["storage", "house", { pvKwp: 80 }, "size"],
    ["tariff", "house", { powerUse: 90000 }, "size"],
    ["heat-pump", "house", { heating: "gas", fuelUse: 150000 }, "size"],
  ] as const)(
    "%s in %s with %o is looked at together",
    (product, building, answers, reason) => {
      expect(estimateFor(caseOf(product, answers, building), RATES)).toEqual({
        reason,
      });
    }
  );
});

describe("heat pump", () => {
  it("calculates from the yearly use, which is the closest", () => {
    // 20,000 kWh gas at 75 to 92 % = 15,000 to 18,400 kWh heat.
    const result = estimate("heat-pump", {
      constructionYear: 1975,
      livingArea: 140,
      heating: "gas",
      fuelUse: 20000,
      emission: "radiators",
    });
    expect(rangeOf(result, "heat")).toEqual({ from: 15000, to: 18400 });
    // 15,000 / 1,800 h and 18,400 / 1,500 h
    expect(rangeOf(result, "load")).toEqual({ from: 8, to: 13 });
    // 15,000 / 3.4 and 18,400 / 2.6
    expect(rangeOf(result, "heatPumpPower")).toEqual({ from: 4400, to: 7100 });
    // 20,000 kWh at 12.4 ct, 10 % less and more
    expect(rangeOf(result, "costToday")).toEqual({ from: 2230, to: 2730 });
  });

  it("asks for the insulation only without the yearly use", () => {
    const known = { heating: "oil", fuelUse: 2000 };
    expect(questionsFor("heat-pump", "house", known)).not.toContain(
      "insulation"
    );
    expect(questionsFor("heat-pump", "house", { heating: UNSURE })).toContain(
      "insulation"
    );
  });

  it("compares with today only if the heating is known", () => {
    const result = estimate("heat-pump", { constructionYear: 1970 });
    expect(rangeOf(result, "costToday")).toBeUndefined();
    expect(result.verdict).toBe("open");
  });

  it("needs less heat the better the house is insulated", () => {
    const none = demandPerArea(1970, "house", "none");
    const partly = demandPerArea(1970, "house", "partly");
    const full = demandPerArea(1970, "house", "full");
    expect(full.to).toBeLessThan(partly.from);
    expect(partly.to).toBeLessThan(none.to);
    // „Weiß ich nicht“ covers both.
    expect(demandPerArea(1970, "house", null)).toEqual({
      from: partly.from,
      to: none.to,
    });
  });

  it("points to the insulation first where much heat is lost", () => {
    const keys = (answers: AdviserAnswers) =>
      estimate("heat-pump", answers).hints.map(({ key }) => key);
    expect(keys({ livingArea: 100, heating: "gas", fuelUse: 25000 })).toContain(
      "envelopeFirst"
    );
    expect(
      keys({ livingArea: 150, heating: "gas", fuelUse: 9000 })
    ).not.toContain("envelopeFirst");
  });
});

describe("storage", () => {
  it("follows the smaller of system and yearly use", () => {
    const result = estimate("storage", { pvKwp: 10, powerUse: 4000 });
    expect(rangeOf(result, "storageSize")).toEqual({ from: 4, to: 6 });
  });

  it("helps more if nobody is at home during the day", () => {
    const extra = (daytime: string) =>
      rangeOf(
        estimate("storage", { pvKwp: 6, powerUse: 4000, daytime }),
        "extraOwnUse"
      )?.to ?? 0;
    expect(extra("away")).toBeGreaterThan(extra("home"));
  });

  it("advises against it if there is hardly any surplus", () => {
    const result = estimate("storage", { pvKwp: 1.5, powerUse: 5000 });
    expect(result.verdict).toBe("unlikely");
    expect(result.figures).toEqual([]);
    expect(result.hints[0].key).toBe("littleSurplus");
  });
});

describe("renovation", () => {
  it("puts the envelope before the heating and leaves out what is done", () => {
    const result = estimate("renovation", {
      constructionYear: 1965,
      done: ["windows"],
    });
    expect(result.measures.map(({ key }) => key)).toEqual([
      "roof",
      "cellar",
      "walls",
      "heating",
    ]);
    // The range of the whole house is about a house as built.
    expect(result.figures).toEqual([]);
  });

  it.each(["costs", "comfort", "heating"])(
    "ends with the heating for the goal %s",
    (goal) => {
      const { measures } = estimate("renovation", { goal });
      expect(measures).toHaveLength(5);
      expect(measures[4].key).toBe("heating");
      const keys = measures.map(({ key }) => key);
      expect(keys.indexOf("windows")).toBeLessThan(keys.indexOf("walls"));
    }
  );

  it("promises nothing for a new house", () => {
    const result = estimate("renovation", { constructionYear: 2015 });
    expect(result.verdict).toBe("unlikely");
    expect(result.measures).toEqual([]);
  });
});

describe("dynamic tariff", () => {
  it("is share · use · price difference − fixed costs", () => {
    // 20 % of 4,000 kWh at 5 ct = 40 euro, minus 24
    expect(
      tariffAdvantage({ from: 0, to: 0.2 }, 4000, { from: 2, to: 5 }, 24)
    ).toEqual({ from: -24, to: 16 });
  });

  it("shows the dear week and says who should leave it", () => {
    const result = estimate("tariff", { powerUse: 3500, shiftable: "little" });
    expect(result.verdict).toBe("unlikely");
    // 3,500 / 52 kWh at 7 to 24 ct plus 20 % tax
    expect(rangeOf(result, "badWeek")).toEqual({ from: 5, to: 20 });
    expect(result.hints.map(({ key }) => key)).toContain("noContractAdvice");
  });
});

describe("what comes from outside", () => {
  it("refuses an unfinished or invented case", () => {
    const valid = caseOf("storage", { pvKwp: 5 });
    expect(parseAdviserCase(valid)).toEqual(valid);
    expect(parseAdviserCase({ ...valid, answers: {} })).toBeNull();
    expect(parseAdviserCase({ ...valid, product: "boat" })).toBeNull();
    expect(parseAdviserCase({ ...valid, version: 2 })).toBeNull();
    expect(
      parseAdviserCase({
        ...valid,
        answers: { ...valid.answers, daytime: "<script>" },
      })
    ).toBeNull();
  });

  it("leaves out answers that no longer belong to it", () => {
    const answers = { special: "monument", constructionYear: 1900 };
    expect(caseOf("heat-pump", answers).answers).toEqual({
      special: "monument",
    });
  });

  it("keeps the prices of that day with the Anfrage", () => {
    const rates = ratesFrom(
      { electricityCt: 28, priceSource: "Netz", priceDay: "1.2.2027" },
      { yearlyFee: 12 }
    );
    expect(rates.prices.electricityCt).toEqual({
      value: 28,
      source: "Netz",
      assumed: false,
      asOf: "2027-02-01",
    });
    expect(rates.prices.gasCt).toBe(STANDARD_PRICES.gasCt);
    const stored = JSON.parse(JSON.stringify({ ...caseOf("tariff"), rates }));
    expect(parseAdviserRequest(stored)?.rates).toEqual(rates);
  });

  it("keeps the estimate itself, whatever the guide values say later", () => {
    for (const product of ADVISER_PRODUCTS) {
      const request = requestOf(caseOf(product), RATES, "2026-12-30");
      const stored = JSON.parse(JSON.stringify(request));
      expect(parseAdviserRequest(stored)).toEqual(request);
      expect(request.estimate?.result).toEqual(
        estimateFor(caseOf(product), RATES)
      );
    }
    const together = requestOf(caseOf("heat-pump", {}, "business"), RATES);
    expect(together.estimate?.result).toEqual({ reason: "business" });
  });

  it("does not believe an estimate that is not ours", () => {
    const request = requestOf(caseOf("storage"), RATES, "2026-12-30");
    const change = (more: object) =>
      parseAdviserRequest({
        ...request,
        estimate: {
          day: "2026-12-30",
          result: { ...request.estimate?.result, ...more },
        },
      })?.estimate;
    expect(change({})).toEqual(request.estimate);
    expect(change({ verdict: "sure" })).toBeNull();
    expect(change({ figures: [{ key: "heat" }] })).toBeNull();
    expect(change({ hints: [{ key: "<b>x</b>" }] })).toBeNull();
    expect(change({ bases: "none" })).toBeNull();
    // An Anfrage from before it was stored.
    const { estimate: _none, ...before } = request;
    expect(parseAdviserRequest(before)?.estimate).toBeNull();
  });

  it("marks a changed price without a source as an assumption", () => {
    const { prices } = ratesFrom({ gasCt: 9 }, null);
    expect(prices.gasCt).toMatchObject({ value: 9, assumed: true });
  });
});
