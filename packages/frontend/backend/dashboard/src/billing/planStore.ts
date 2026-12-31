/**
 * The plans and vouchers of the operator in the database. Server only; the
 * routes look after the rights. A company only gets what is meant for it
 * (`offeredPlans`, `findCoupon` with the code it typed).
 */
import CouponModel, { type CouponDocument } from "../db/models/coupon";
import PlanModel, {
  type PlanDocument,
  type StoredPrice,
} from "../db/models/plan";
import { isDocumentId } from "../platform/inputs";
import { type Coupon, type CouponInput, readCouponCode } from "./coupons";
import type { BillingGateway, GatewayItem } from "./gateway";
import {
  type BillingInterval,
  isOfferedTo,
  type Plan,
  type PlanChoice,
  type PlanInput,
} from "./plans";

export async function connect(): Promise<void> {
  // Imported here: without MONGODB_URI this module still loads (tests).
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

/* Plans ------------------------------------------------------------ */

/** Without what only the server needs (ids at the payment service). */
const toPlan = (doc: PlanDocument): Plan => ({
  id: String(doc._id),
  name: doc.name,
  description: doc.description,
  points: [...doc.points],
  monthCents: doc.monthCents,
  yearCents: doc.yearCents,
  personMonthCents: doc.personMonthCents,
  personYearCents: doc.personYearCents,
  trialDays: doc.trialDays,
  limits: { ...doc.limits },
  features: doc.features ? [...doc.features] : null,
  kinds: [...doc.kinds],
  visible: doc.visible,
  order: doc.order,
  retired: !!doc.retiredAt,
});

/** How long another server may still answer with the old limits. */
const CACHE_TTL_MS = 30_000;
const memory = new Map<string, { plan: Plan | null; at: number }>();
export const clearPlanCache = (): void => memory.clear();

export async function listPlans(): Promise<Plan[]> {
  await connect();
  const docs = await PlanModel.find({})
    .sort({ order: 1, createdAt: 1 })
    .lean<PlanDocument[]>();
  return docs.map(toPlan);
}

export async function findPlan(id: string | null): Promise<Plan | null> {
  if (!isDocumentId(id)) return null;
  await connect();
  const doc = await PlanModel.findById(id).lean<PlanDocument>();
  return doc && toPlan(doc);
}

/** For the limits, which are asked for all the time. */
export async function knownPlan(id: string | null): Promise<Plan | null> {
  if (!id) return null;
  const known = memory.get(id);
  if (known && Date.now() - known.at < CACHE_TTL_MS) return known.plan;
  const plan = await findPlan(id);
  memory.set(id, { plan, at: Date.now() });
  return plan;
}

/** What this kind of company can choose from. */
export const offeredPlans = async (kind: string): Promise<Plan[]> =>
  (await listPlans()).filter((plan) => isOfferedTo(plan, kind));

export async function createPlan(input: PlanInput): Promise<Plan> {
  await connect();
  const doc = await PlanModel.create(input);
  return (await findPlan(String(doc._id)))!;
}

/** Returns what it replaced; null if there is no such plan. */
export async function changePlan(
  id: string,
  change: Partial<PlanInput> & { retiredAt?: Date | null }
): Promise<Plan | null> {
  if (!isDocumentId(id)) return null;
  await connect();
  const before = await PlanModel.findOneAndUpdate(
    { _id: id },
    { $set: change },
    { new: false, runValidators: true }
  ).lean<PlanDocument>();
  clearPlanCache();
  return before && toPlan(before);
}

export async function deletePlan(id: string): Promise<void> {
  if (!isDocumentId(id)) return;
  await connect();
  await PlanModel.deleteOne({ _id: id });
  clearPlanCache();
}

/* Prices at the payment service ------------------------------------ */

/** Seen in this process; asking again each time would only cost time. */
const checked = new Set<string>();

async function priceId(
  gateway: BillingGateway,
  plan: { id: string; name: string },
  wanted: Pick<StoredPrice, "slot" | "interval" | "cents">
): Promise<string> {
  const doc = await PlanModel.findById(plan.id).lean<PlanDocument>();
  const isWanted = (price: StoredPrice) =>
    price.mode === gateway.mode &&
    price.slot === wanted.slot &&
    price.interval === wanted.interval &&
    price.cents === wanted.cents;
  // The last one: older ones may belong to an account that is gone.
  const known = doc?.prices.filter(isWanted).at(-1);
  if (known) {
    if (checked.has(known.priceId) || (await gateway.hasPrice(known.priceId))) {
      checked.add(known.priceId);
      return known.priceId;
    }
  }
  const id = await gateway.createPrice({
    planId: plan.id,
    name:
      wanted.slot === "base"
        ? `Paket ${plan.name}`
        : `Paket ${plan.name}: zusätzliche Person`,
    ...wanted,
  });
  await PlanModel.updateOne(
    { _id: plan.id },
    { $push: { prices: { mode: gateway.mode, ...wanted, priceId: id } } }
  );
  checked.add(id);
  return id;
}

/** A choice as the payment service needs it, at the agreed prices. */
export async function gatewayItems(
  gateway: BillingGateway,
  plan: { id: string; name: string },
  choice: Pick<PlanChoice, "persons"> & {
    interval: BillingInterval;
    baseCents: number;
    personCents: number;
  }
): Promise<GatewayItem[]> {
  await connect();
  const { interval, persons, baseCents, personCents } = choice;
  const items: GatewayItem[] = [
    {
      slot: "base",
      priceId: await priceId(gateway, plan, {
        slot: "base",
        interval,
        cents: baseCents,
      }),
      quantity: 1,
    },
  ];
  if (persons > 0) {
    items.push({
      slot: "person",
      priceId: await priceId(gateway, plan, {
        slot: "person",
        interval,
        cents: personCents,
      }),
      quantity: persons,
    });
  }
  return items;
}

/* Vouchers --------------------------------------------------------- */

const toCoupon = (doc: CouponDocument): Coupon => ({
  id: String(doc._id),
  code: doc.code,
  percent: doc.percent,
  cents: doc.cents,
  months: doc.months,
  lastDay: doc.lastDay,
  mostUses: doc.mostUses,
  used: doc.used,
  retired: !!doc.retiredAt,
});

export async function listCoupons(): Promise<Coupon[]> {
  await connect();
  const docs = await CouponModel.find({})
    .sort({ createdAt: -1 })
    .lean<CouponDocument[]>();
  return docs.map(toCoupon);
}

export async function findCoupon(code: unknown): Promise<Coupon | null> {
  const wanted = readCouponCode(code);
  if (!wanted) return null;
  await connect();
  const doc = await CouponModel.findOne({
    code: wanted,
  }).lean<CouponDocument>();
  return doc && toCoupon(doc);
}

/** Null if the code is taken; a retired one keeps its code as well. */
export async function createCoupon(input: CouponInput): Promise<Coupon | null> {
  await connect();
  try {
    await CouponModel.create(input);
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return null;
    throw error;
  }
  return findCoupon(input.code);
}

export async function retireCoupon(
  id: string,
  retired: boolean
): Promise<Coupon | null> {
  if (!isDocumentId(id)) return null;
  await connect();
  const doc = await CouponModel.findOneAndUpdate(
    { _id: id },
    { $set: { retiredAt: retired ? new Date() : null } },
    { new: true }
  ).lean<CouponDocument>();
  return doc && toCoupon(doc);
}

export async function countCouponUse(code: string): Promise<void> {
  await connect();
  await CouponModel.updateOne({ code }, { $inc: { used: 1 } });
}

export async function gatewayCoupon(
  gateway: BillingGateway,
  coupon: Coupon
): Promise<string> {
  await connect();
  const doc = await CouponModel.findById(coupon.id).lean<CouponDocument>();
  const known = doc?.stored.filter(({ mode }) => mode === gateway.mode).at(-1);
  if (known && (await gateway.hasCoupon(known.couponId))) return known.couponId;
  const couponId = await gateway.createCoupon(coupon.code, coupon);
  await CouponModel.updateOne(
    { _id: coupon.id },
    { $push: { stored: { mode: gateway.mode, couponId } } }
  );
  return couponId;
}
