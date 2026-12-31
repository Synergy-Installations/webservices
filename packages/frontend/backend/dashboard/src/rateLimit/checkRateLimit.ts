import { NoCompanyError } from "../platform/companyContext";
import { ownDocumentId } from "../platform/perCompany";
import {
  COSTLY_LIMITS,
  type CostlyWork,
  RATE_LIMITS,
  type RateLimitedRoute,
} from "./limits";
import { hashSender, senderFromHeaders } from "./sender";
import {
  DAY_MS,
  HOUR_MS,
  decide,
  windowAt,
  type RateLimitDecision,
} from "./window";

/** Adds one to a counter and returns the new value. */
export type CountHit = (id: string, expiresAt: Date) => Promise<number>;

/** A slow database must not keep a visitor waiting. */
const DATABASE_TIMEOUT_MS = 3000;

const ALLOWED: RateLimitDecision = { allowed: true, retryAfterSeconds: 0 };

/** The counters all limits share, also those of the assistants. */
export const countInMongo: CountHit = async (id, expiresAt) => {
  // Each company has its own limits: requests for one never block another.
  const _id = ownDocumentId(id);
  // Loaded here because the module throws without a configured database, and
  // that must not take the form down either.
  const { dbConnect } = await import("../db/utils/mongodb");
  const { default: RateLimitCounter } =
    await import("../db/models/rateLimitCounter");
  await dbConnect();

  const increment = async (): Promise<number> => {
    const counter = await RateLimitCounter.findOneAndUpdate(
      { _id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true }
    ).lean<{ count: number }>();
    return counter?.count ?? 1;
  };

  try {
    return await increment();
  } catch (error) {
    // Two first requests at the same time: one creates the counter, the other
    // one finds it on the second try.
    if ((error as { code?: number })?.code === 11000) return increment();
    throw error;
  }
};

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface Limits {
  perSenderPerHour: number;
  allPerDay: number;
}

async function check(
  route: string,
  { perSenderPerHour, allPerDay }: Limits,
  sender: string | null,
  now: number,
  countHit: CountHit
): Promise<RateLimitDecision> {
  // The sender comes first, so that one blocked sender does not use up the
  // daily limit of everybody else.
  if (sender) {
    const hour = windowAt(now, HOUR_MS);
    const count = await countHit(
      `${route}:${hashSender(sender, route, hour.start)}`,
      new Date(hour.end)
    );
    const decision = decide(count, perSenderPerHour, hour, now);
    if (!decision.allowed) return decision;
  }

  const day = windowAt(now, DAY_MS);
  const count = await countHit(
    `${route}:all:${new Date(day.start).toISOString().slice(0, 10)}`,
    new Date(day.end)
  );
  const decision = decide(count, allPerDay, day, now);
  if (!decision.allowed) {
    console.warn(`Rate limit: daily limit reached for ${route}`);
  }
  return decision;
}

interface Testing {
  now?: number;
  countHit?: CountHit;
}

/**
 * Counts one request and says whether it may go on. If the database does not
 * answer, the request goes on: a lost inquiry is worse than a missed limit.
 */
export const checkRateLimit = (
  route: RateLimitedRoute,
  headers: Headers,
  testing?: Testing
): Promise<RateLimitDecision> =>
  checkLimits(route, RATE_LIMITS[route], senderFromHeaders(headers), testing);

/**
 * The same for work inside the dashboard. A whole office often has one
 * address, so the person counts, not the connection.
 */
export const checkCostlyWork = (
  work: CostlyWork,
  personId: string,
  testing?: Testing
): Promise<RateLimitDecision> =>
  checkLimits(`costs-${work}`, COSTLY_LIMITS[work], personId, testing);

async function checkLimits(
  route: string,
  limits: Limits,
  sender: string | null,
  { now = Date.now(), countHit = countInMongo }: Testing = {}
): Promise<RateLimitDecision> {
  try {
    return await withTimeout(
      check(route, limits, sender, now, countHit),
      DATABASE_TIMEOUT_MS
    );
  } catch (error) {
    // A mistake in the code, not a problem of the database.
    if (error instanceof NoCompanyError) throw error;
    console.error(`Rate limit not available, ${route} goes on:`, error);
    return ALLOWED;
  }
}
