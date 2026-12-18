/**
 * What a plan already answers in the questionnaire of the website
 * (`LandingPage.ContactUs.Funnel.questions`), so that nobody has to enter the
 * same things twice. Only facts from the plan, no guesses.
 */
import { activeAreas, areaKwp, evaluatePlan } from "./energy";
import { PvArea, PvPlan } from "./plan";

export type PlanAnswer =
  /** A number for a slider. */
  | { uid: string; value: number }
  /** Cards to select, each with the values of its pop-up fields. */
  | { uid: string; cards: Record<string, Record<string, string>> };

/** Uids of the forms in the messages; some names are historical. */
export const PLAN_FORMS = {
  tilt: "interested-products-range-dachneigung",
  roof: "interested-products-dachtyp",
  power: "interested-products-range-2",
  moduleCount: "interested-products-paneele-count",
  modulePower: "interested-products-paneele-power",
  components: "interested-products-komponenten-cards",
} as const;

/** The form that holds the plan itself. */
export const PV_PLAN_FORM = "project-pv-plan-configurator";

const TILT_STEP = 2.5;

function roofCard(area: PvArea): string {
  switch (area.mount) {
    case "flat":
      return "flachdach";
    case "facade":
      return "fassade";
    case "ground":
      return "freilache";
    case "pitched":
      switch (area.covering) {
        case "trapezoid":
          return "trapez";
        case "seam":
          return "falz";
        case "corrugated":
        case "slate":
          return "eternit";
        case "bitumen":
          return "klimasysteme-1";
        default:
          // The card "Ziegel" has kept its old uid.
          return "wärmepumpe";
      }
    default:
      return "klimasysteme-1";
  }
}

export function planAnswers(plan: PvPlan): PlanAnswer[] {
  const result = evaluatePlan(plan);
  if (!result) return [];
  const { size } = result;
  const areas = activeAreas(plan)
    .slice()
    .sort((a, b) => areaKwp(b) - areaKwp(a));
  const answers: PlanAnswer[] = [
    {
      uid: PLAN_FORMS.tilt,
      value: Math.round(areas[0].tilt / TILT_STEP) * TILT_STEP,
    },
    {
      uid: PLAN_FORMS.roof,
      cards: Object.fromEntries(areas.map((area) => [roofCard(area), {}])),
    },
  ];

  // The number of modules only if the visitor has named the modules.
  const { moduleWp } = areas[0];
  const named = areas.every(
    (area) => area.mode === "modules" && area.moduleWp === moduleWp
  );
  if (named) {
    answers.push(
      {
        uid: PLAN_FORMS.moduleCount,
        value: Math.round((size.kwp * 1000) / moduleWp),
      },
      { uid: PLAN_FORMS.modulePower, value: moduleWp }
    );
  }
  answers.push(
    { uid: PLAN_FORMS.power, value: size.kwp },
    {
      uid: PLAN_FORMS.components,
      cards: {
        paneele: named ? { leistung: `${moduleWp} Wp` } : {},
        wechselrichter: {},
        ...(size.storageKwh > 0
          ? { speicher: { groesse: `${size.storageKwh} kWh` } }
          : {}),
        unterkonstruktion: {},
      },
    }
  );
  return answers;
}
