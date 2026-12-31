/** A plan as it is typed: numbers and prices stay text until saved. Pure. */
import type {
  Plan,
  PlanInput,
} from "@com.synergy/frontend-backend-dashboard/billing/plans";
import {
  ROOM_KEYS,
  type Room,
} from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import type { NewCompanyKind } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { centsToInput } from "@com.synergy/frontend-backend-dashboard/platform/money";

export const PRICE_FIELDS = {
  monthCents: "Preis im Monat",
  yearCents: "Preis im Jahr",
  personMonthCents: "Jede weitere Person im Monat",
  personYearCents: "Jede weitere Person im Jahr",
} as const satisfies Partial<Record<keyof PlanInput, string>>;
export type PriceField = keyof typeof PRICE_FIELDS;
const PRICE_KEYS = Object.keys(PRICE_FIELDS) as PriceField[];

/** Labels of the limits, with what is counted. */
export const LIMIT_FIELDS: Record<Room, { label: string; unit?: string }> = {
  users: { label: "Personen" },
  projects: { label: "Laufende Projekte" },
  storage: { label: "Speicher", unit: "GB" },
  questionnaires: { label: "Fragebögen" },
  assistant: { label: "Assistent im Monat", unit: "Dollar" },
};

export interface PlanDraft
  extends
    Record<PriceField, string>,
    Pick<PlanInput, "name" | "description" | "visible" | "features"> {
  /** One in each line. */
  points: string;
  trialDays: string;
  order: string;
  kinds: NewCompanyKind[];
  limits: Record<Room, string> & { ownDomain: boolean; singleSignOn: boolean };
}

const textOf = (value: number | null) => (value === null ? "" : String(value));
const record = <K extends string, V>(
  keys: readonly K[],
  value: (key: K) => V
): Record<K, V> =>
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, V>;

export const planDraftOf = (plan: Plan | null): PlanDraft => ({
  name: plan?.name ?? "",
  description: plan?.description ?? "",
  points: plan?.points.join("\n") ?? "",
  ...record(PRICE_KEYS, (key) => {
    const cents = plan?.[key] ?? null;
    return cents === null ? "" : centsToInput(cents);
  }),
  trialDays: textOf(plan?.trialDays ?? 0),
  order: textOf(plan?.order ?? 0),
  kinds: plan?.kinds ?? ["subcontractor", "business"],
  // A new plan is finished first and shown then.
  visible: plan?.visible ?? false,
  features: plan?.features ?? null,
  limits: {
    ...record(ROOM_KEYS, (room) => textOf(plan?.limits[room] ?? null)),
    ownDomain: plan?.limits.ownDomain ?? false,
    singleSignOn: plan?.limits.singleSignOn ?? false,
  },
});

/** For `parsePlan`, which reads the numbers and says what is wrong. */
export const planBodyOf = (draft: PlanDraft) => ({
  ...draft,
  points: draft.points.split("\n"),
});

/** Does it cost anything else than before? Then the operator has to know. */
export const hasNewPrice = (before: Plan, after: PlanInput): boolean =>
  PRICE_KEYS.some((key) => before[key] !== after[key]);
