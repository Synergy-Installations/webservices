/**
 * What the Berater may show right now: the switches, the prices of the
 * settings and released funding. Server only.
 */
import type { FeatureStates } from "../platform/features";
import { loadFeatures } from "../platform/featureStore";
import { TENANT_ID } from "../platform/tenant";
import { type FundingInfo, type FundingInput, publicFunding } from "./funding";
import { type AdviserRates, ratesFrom } from "./result";
import { type AdviserGoal, GOAL_FEATURES, openTopics } from "./topics";

export interface AdviserOffer {
  open: AdviserGoal[];
  rates: AdviserRates;
  funding: FundingInfo[];
}

/** The goals that are switched on; none while the Berater itself is off. */
export const openGoals = (features: FeatureStates): AdviserGoal[] =>
  features.adviser.active
    ? (Object.keys(GOAL_FEATURES) as (keyof typeof GOAL_FEATURES)[]).filter(
        (goal) => features[GOAL_FEATURES[goal]].active
      )
    : [];

export const adviserRates = (features: FeatureStates): AdviserRates =>
  ratesFrom(features.adviser.config, features.adviserTariff.config);

/**
 * Released funding, for whoever asked for the switch `fundingInfo`. Everything
 * works without it, so a problem only leaves it out.
 */
export async function readFunding(): Promise<FundingInfo[]> {
  try {
    const { dbConnect } = await import("../db/utils/mongodb");
    await dbConnect();
    const { default: Funding } = await import("../db/models/funding");
    const entries = await Funding.find({ tenantId: TENANT_ID, released: true })
      .sort({ agency: 1, measure: 1 })
      .lean<(FundingInput & { _id: unknown })[]>();
    return publicFunding(entries);
  } catch (error) {
    console.error("FUNDING_NOT_READ", error);
    return [];
  }
}

/** Null if the Berater is switched off or has nothing to offer. */
export async function loadAdviser(): Promise<AdviserOffer | null> {
  const features = await loadFeatures();
  const open = openGoals(features);
  if (!openTopics(open).length) return null;
  return {
    open,
    rates: adviserRates(features),
    funding: features.fundingInfo.active ? await readFunding() : [],
  };
}
