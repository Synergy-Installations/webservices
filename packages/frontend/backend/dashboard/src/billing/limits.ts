/**
 * What a company may use, by its subscription. Server only.
 *
 * The operator, everybody as long as „Abos“ is switched off, and companies
 * without a plan have no limits. Only whoever set up a company alone gets
 * those of the smallest plan until there is one (withoutPlan.ts).
 */
import Subscription, {
  type SubscriptionInterface,
} from "../db/models/subscription";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import type { FeatureKey } from "../platform/features";
import { isFeatureKey } from "../platform/features";
import { isFeatureOn } from "../platform/featureStore";
import { PerCompany } from "../platform/perCompany";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { PLAN_HINT_FOR_OTHERS } from "./planHint";
import type { PlanLimits } from "./plans";
import { connect, knownPlan } from "./planStore";
import { GIGABYTE, type Room, ROOMS, roomText } from "./rooms";

export { type Room, ROOMS } from "./rooms";

/** The highest number of each; null = no limit. */
export interface CompanyLimits extends Record<Room, number | null> {
  ownDomain: boolean;
  singleSignOn: boolean;
  /** Functions the subscription allows; null = all of them. */
  features: readonly FeatureKey[] | null;
}

export const UNLIMITED: CompanyLimits = {
  users: null,
  projects: null,
  storage: null,
  questionnaires: null,
  assistant: null,
  ownDomain: true,
  singleSignOn: true,
  features: null,
};

/** A plan with its additional persons, storage in bytes. */
export const limitsOfPlan = (
  plan: { limits: PlanLimits; features: string[] | null },
  persons: number
): CompanyLimits => ({
  ...plan.limits,
  users: plan.limits.users === null ? null : plan.limits.users + persons,
  storage: plan.limits.storage === null ? null : plan.limits.storage * GIGABYTE,
  features: plan.features ? plan.features.filter(isFeatureKey) : null,
});

/**
 * „Abos“ as the operator switched it. Asked in the frame of the operator,
 * who has no limits: so the switches may ask for the limits in turn.
 */
export const areSubscriptionsOn = (): Promise<boolean> =>
  runAsCompany(OPERATOR_ID, () => isFeatureOn("subscriptions"));

/** How long another server may still answer with the old plan. */
const CACHE_TTL_MS = 30_000;
const memory = new PerCompany<{ value: CompanyLimits; at: number }>();
/** Of this company, after its plan changed. */
export const clearLimits = (): void => memory.clear();

/** The limits of the company of the frame. */
export async function companyLimits(): Promise<CompanyLimits> {
  // First, and without the database.
  if (isOperatorId(currentCompanyId())) return UNLIMITED;
  if (!(await areSubscriptionsOn())) return UNLIMITED;
  const known = memory.get();
  if (known && Date.now() - known.at < CACHE_TTL_MS) return known.value;
  try {
    await connect();
    const subscription = await Subscription.findOne(
      {},
      "planId persons state"
    ).lean<Pick<SubscriptionInterface, "planId" | "persons" | "state">>();
    const hasPlan = !!subscription && subscription.state !== "none";
    // Imported here: most have a plan, and it asks for functions itself.
    const plan = hasPlan
      ? await knownPlan(subscription.planId)
      : await (await import("./withoutPlan")).ownLentPlan();
    const value = plan
      ? limitsOfPlan(plan, hasPlan ? subscription.persons : 0)
      : UNLIMITED;
    memory.set({ value, at: Date.now() });
    return value;
  } catch (error) {
    // Nobody is stopped in the middle of their work because of this.
    console.error("LIMITS_NOT_READ", error);
    return known?.value ?? UNLIMITED;
  }
}

export interface NoRoom {
  room: Room;
  /** Which limit it is and who can change it. */
  message: string;
}

/** „Personen: höchstens 3“ */
const allowed = (room: Room, most: number): string =>
  `${ROOMS[room]}: höchstens ${roomText(room, most)}`;

/**
 * Is there room for `amount` more (bytes for "storage")? Null if so. Ask
 * before anything is saved, never in the middle. What a customer sends from
 * outside is never refused: the company would lose it.
 *
 * "assistant" asks whether anything is left; nobody knows before how much a
 * question will cost.
 */
export async function requireRoom(
  room: Room,
  amount = 1
): Promise<NoRoom | null> {
  const most = (await companyLimits())[room];
  if (most === null) return null;
  // Imported here: it reads from everywhere, and most have no limits.
  const { noteUpload, usedOf } = await import("./usage");
  const used = await usedOf(room);
  const hasRoom = room === "assistant" ? used < most : used + amount <= most;
  if (hasRoom) {
    if (room === "storage") noteUpload(amount);
    return null;
  }
  return {
    room,
    message: `Damit wäre die Grenze Ihres Pakets überschritten (${allowed(room, most)}). ${PLAN_HINT_FOR_OTHERS}`,
  };
}
