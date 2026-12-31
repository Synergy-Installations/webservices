import { roofKwp } from "@com.synergy/frontend-backend-dashboard/pvEnergy";
import {
  newPvArea,
  type PvArea,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  hasCrossingEdges,
  polygonAreaM2,
} from "@com.synergy/frontend-backend-dashboard/pvRoofGeometry";

export const PV_STEPS = [
  "building",
  "consumption",
  "roof",
  "result",
  "contact",
] as const;
export type PvStep = (typeof PV_STEPS)[number];

export interface StepProps {
  plan: PvPlan;
  onChange: (changes: Partial<PvPlan>) => void;
}

/** The areas of the plan; a first one to fill in if there is none yet. */
export function areasOf(plan: PvPlan): PvArea[] {
  if (plan.areas.length > 0) return plan.areas;
  const mount =
    plan.situation === "apartment"
      ? "balcony"
      : plan.situation === "business"
        ? "flat"
        : "pitched";
  return [newPvArea("area-1", mount)];
}

/** Its size comes from a drawing whose lines cross: it would be too small. */
export const isCrossed = ({ mode, polygon, areaM2 }: PvArea): boolean =>
  mode === "area" &&
  hasCrossingEdges(polygon) &&
  // Not if somebody typed in the square metres afterwards.
  areaM2 === Math.round(polygonAreaM2(polygon));

/** Text for what a step still needs before the next one; null = complete. */
export function missingIn(step: PvStep, plan: PvPlan): string | null {
  if (step === "building") return plan.situation ? null : "building.missing";
  if (step === "roof") {
    const active = areasOf(plan).filter((area) => area.active);
    if (active.some(isCrossed)) return "roof.crossing";
    if (roofKwp(plan) <= 0) {
      return active.length ? "roof.missing" : "roof.allOff";
    }
  }
  return null;
}
