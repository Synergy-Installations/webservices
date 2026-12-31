/**
 * The plans as the website shows them. Pure, also for the browser: only what
 * the operator offers right now, and nothing that is for the server.
 */
import {
  FEATURE_KEYS,
  featureDefinition,
  type FeatureKey,
} from "../platform/features";
import type { NewCompanyKind } from "../platform/companyRules";
import { sumCents, timesCents } from "../platform/money";
import type { Plan, PlanLimits } from "./plans";

export interface PublicPlan {
  id: string;
  name: string;
  description: string;
  points: string[];
  monthCents: number | null;
  yearCents: number | null;
  personMonthCents: number | null;
  personYearCents: number | null;
  trialDays: number;
  limits: PlanLimits;
  kinds: NewCompanyKind[];
}

export interface Pricing {
  plans: PublicPlan[];
  /** Functions that some plans have and others do not. */
  differences: { key: string; name: string; planIds: string[] }[];
  /** People can set up their company themselves. */
  canSignUp: boolean;
  /** So long it works without a plan after that. */
  daysWithoutPlan: number;
}

const costsSomething = ({ monthCents, yearCents }: Plan): boolean =>
  (monthCents ?? 0) > 0 || (yearCents ?? 0) > 0;

const toPublic = ({
  id,
  name,
  description,
  points,
  monthCents,
  yearCents,
  personMonthCents,
  personYearCents,
  trialDays,
  limits,
  kinds,
}: Plan): PublicPlan => ({
  id,
  name,
  description,
  points,
  monthCents,
  yearCents,
  personMonthCents,
  personYearCents,
  trialDays,
  limits,
  kinds,
});

/** Up to the plan, not about the platform or in every one. */
const isPlanned = (key: FeatureKey): boolean => {
  const { operatorOnly, inEveryPlan, inProgress } = featureDefinition(key);
  return !operatorOnly && !inEveryPlan && !inProgress;
};

/** Null while there is no visible plan with a price: then no page. */
export function pricingOf(
  plans: readonly Plan[],
  signUp: Pick<Pricing, "canSignUp" | "daysWithoutPlan">
): Pricing | null {
  const offered = plans.filter(({ visible, retired }) => visible && !retired);
  if (!offered.some(costsSomething)) return null;
  const differences = FEATURE_KEYS.filter(isPlanned).flatMap((key) => {
    const having = offered.filter(
      ({ features }) => features === null || features.includes(key)
    );
    return having.length && having.length < offered.length
      ? [
          {
            key,
            name: featureDefinition(key).name,
            planIds: having.map(({ id }) => id),
          },
        ]
      : [];
  });
  return { plans: offered.map(toPublic), differences, ...signUp };
}

/** What a year costs less than twelve months; null if nothing. */
export function yearlySaving({
  monthCents,
  yearCents,
}: Pick<PublicPlan, "monthCents" | "yearCents">): number | null {
  if (monthCents === null || yearCents === null) return null;
  const saving = sumCents([timesCents(monthCents, 12), -yearCents]);
  return saving > 0 ? saving : null;
}

/**
 * The kinds to choose from, if not every plan is for every kind. Empty:
 * nothing to choose, all plans are for everybody.
 */
export function kindsToChoose(plans: readonly PublicPlan[]): NewCompanyKind[] {
  const kinds = Array.from(new Set(plans.flatMap(({ kinds }) => kinds)));
  return plans.every((plan) => plan.kinds.length === kinds.length) ? [] : kinds;
}
