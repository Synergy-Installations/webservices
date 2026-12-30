/**
 * Renovating: which parts of the house come first and what each can save,
 * always the envelope before the heating. Pure.
 */
import { choiceOr, numberOr } from "./assumed";
import {
  buildingAgeOf,
  realUseBasis,
  sharedWallsBasis,
  typologyBasis,
} from "./heatPumpValues";
import { demandPerArea } from "./heatPump";
import type { AdviserAnswers } from "./questions";
import {
  type EnvelopeMeasure,
  innerOrderBasis,
  MEASURE_ORDER,
  orderBasis,
  SAVINGS,
  savingsBasis,
} from "./renovationValues";
import type { AdviserEstimate, Hint, Measure } from "./result";
import type { AdviserBuilding } from "./topics";
import { type Basis, figure } from "./values";

export function renovationEstimate(
  answers: AdviserAnswers,
  building: Exclude<AdviserBuilding, "business">
): AdviserEstimate {
  const year = numberOr(answers, "constructionYear", building);
  const { renovated } = buildingAgeOf(year);
  const hints: Hint[] = building === "apartments" ? [{ key: "community" }] : [];

  // Built well insulated: the guide values are about older houses.
  if (!renovated) {
    return {
      verdict: "unlikely",
      figures: [],
      measures: [],
      hints: [{ key: "newHouse" }, ...hints],
      bases: [typologyBasis],
    };
  }

  const done = Array.isArray(answers.done) ? answers.done : [];
  const open = MEASURE_ORDER[choiceOr(answers, "goal")].filter(
    (measure: EnvelopeMeasure) => !done.includes(measure)
  );
  const measures: Measure[] = [
    ...open.map((key) => ({ key, saving: SAVINGS[key] })),
    { key: "heating", saving: null },
  ];
  const bases: Basis[] = [savingsBasis, orderBasis, innerOrderBasis];

  const figures = [];
  if (!done.length) {
    const before = demandPerArea(year, building, "none");
    const after = renovated[building];
    figures.push(
      figure(
        "wholeEnvelope",
        {
          from: Math.max(0, 1 - after.to / before.from) * 100,
          to: Math.max(0, 1 - after.from / before.to) * 100,
        },
        "percent",
        [
          typologyBasis,
          realUseBasis,
          ...(building === "house" ? [] : [sharedWallsBasis]),
        ]
      )
    );
  }
  if (open.length > 1) hints.push({ key: "notAdded" });
  hints.push({ key: "renovationPlan" });
  return {
    verdict: year >= 1990 ? "open" : "good",
    figures,
    measures,
    hints,
    bases,
  };
}
