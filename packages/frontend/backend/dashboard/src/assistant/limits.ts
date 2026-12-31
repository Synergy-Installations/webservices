/**
 * How much the assistants may be used, from the settings page. The one on the
 * website has limits of its own, so visitors cannot use up what the office
 * needs. Without an answer of the database nobody is let in: every answer
 * costs money. Server only.
 */
import { costInMonth, databaseMeter } from "../ai/usage";
import { requireRoom } from "../billing/limits";
import { tenthsOfDollars } from "../ai/prices";
import type { FeatureKey } from "../platform/features";
import { currentCompanyId } from "../platform/companyContext";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { isOperatorId } from "../platform/tenant";
import { timeLimit } from "../platform/timeLimit";
import { type CountHit, countInMongo } from "../rateLimit/checkRateLimit";
import { hashSender, senderFromHeaders } from "../rateLimit/sender";
import { DAY_MS, HOUR_MS, windowAt } from "../rateLimit/window";

/** A slow database must not keep a visitor waiting. */
const DATABASE_MS = 3_000;

/** The switches of the assistant in the dashboard share one budget. */
export const DASHBOARD_FEATURES = [
  "dashboardAssistant",
  "dashboardAssistantCrew",
  "dashboardAssistantCustomers",
  "dashboardAssistantPartners",
] as const satisfies readonly FeatureKey[];
export type DashboardAssistantFeature = (typeof DASHBOARD_FEATURES)[number];

const isWithinBudget = async (
  features: readonly FeatureKey[],
  dollars: number
): Promise<boolean> => (await costInMonth(features)) < tenthsOfDollars(dollars);

/**
 * May this person ask now? A new question counts towards the day; going on
 * with one after `continue` does not.
 */
export async function mayAskInDashboard(
  {
    feature,
    ownerId,
    isNew,
  }: { feature: DashboardAssistantFeature; ownerId: string; isNew: boolean },
  {
    now = Date.now(),
    countHit = countInMongo,
  }: { now?: number; countHit?: CountHit } = {}
): Promise<boolean> {
  if (!(await isFeatureOn(feature))) return false;
  // The subscription of the company counts everybody who asks there.
  if (await requireRoom("assistant")) return false;
  const { questionsPerDay, dollarsPerMonth } =
    await featureConfig("dashboardAssistant");
  if (!(await isWithinBudget(DASHBOARD_FEATURES, dollarsPerMonth))) {
    return false;
  }
  // „Obergrenze für Claude“ is for the office.
  if (feature === "dashboardAssistant" && !(await databaseMeter.mayCall())) {
    return false;
  }
  if (!isNew) return true;
  const count = await countHit(
    `dashboard-assistant:${ownerId}:${todayInVienna(new Date(now))}`,
    new Date(now + 2 * DAY_MS)
  );
  return count <= questionsPerDay;
}

const dayId = (now: number) => {
  const day = windowAt(now, DAY_MS);
  return {
    id: `website-assistant:all:${new Date(day.start).toISOString().slice(0, 10)}`,
    end: new Date(day.end),
  };
};

/** Only on our own website, not under the address of another company. */
export const isWebsiteAssistantHere = async (): Promise<boolean> =>
  isOperatorId(currentCompanyId()) && (await isFeatureOn("websiteAssistant"));

/**
 * Counts one answer for this visitor and says whether Claude may give it. The
 * sender is only stored as a hash that changes every hour, like for forms.
 */
export async function mayAnswerVisitor(
  headers: Headers,
  {
    now = Date.now(),
    countHit = countInMongo,
  }: { now?: number; countHit?: CountHit } = {}
): Promise<boolean> {
  try {
    return await timeLimit(DATABASE_MS)(async () => {
      if (!(await isWebsiteAssistantHere())) return false;
      const { answersPerHour, answersPerDay, dollarsPerMonth } =
        await featureConfig("websiteAssistant");
      if (!(await isWithinBudget(["websiteAssistant"], dollarsPerMonth))) {
        return false;
      }
      // The sender first, so that one of them does not use up the day.
      const sender = senderFromHeaders(headers);
      if (sender) {
        const hour = windowAt(now, HOUR_MS);
        const hash = hashSender(sender, "website-assistant", hour.start);
        const own = await countHit(
          `website-assistant:${hash}`,
          new Date(hour.end)
        );
        if (own > answersPerHour) return false;
      }
      const day = dayId(now);
      const all = await countHit(day.id, day.end);
      if (all > answersPerDay) {
        console.warn("Assistant on the website: daily limit reached");
      }
      return all <= answersPerDay;
    });
  } catch (error) {
    console.error("ASSISTANT_LIMIT_NOT_READ", error);
    return false;
  }
}

const countsInMongo = async (id: string): Promise<number> => {
  const { dbConnect } = await import("../db/utils/mongodb");
  const { default: RateLimitCounter } =
    await import("../db/models/rateLimitCounter");
  await dbConnect();
  const counter = await RateLimitCounter.findById(id).lean<{
    count: number;
  }>();
  return counter?.count ?? 0;
};

/** Every page of the website asks; the database only once in a minute. */
const STATUS_MS = 60_000;
let status: { value: boolean; at: number } | null = null;

export const clearWebsiteStatus = (): void => {
  status = null;
};

/**
 * Should the website offer the assistant? For the small public route behind
 * the button: switched on, a key is there, the day and the month are not used
 * up. Counts nothing.
 */
export async function isWebsiteAssistantOpen({
  now = Date.now(),
  readCount = countsInMongo,
}: {
  now?: number;
  readCount?: (id: string) => Promise<number>;
} = {}): Promise<boolean> {
  if (!isOperatorId(currentCompanyId())) return false;
  if (status && now - status.at < STATUS_MS) return status.value;
  let value = false;
  try {
    value = await timeLimit(DATABASE_MS)(async () => {
      if (!process.env.ANTHROPIC_API_KEY) return false;
      if (!(await isFeatureOn("websiteAssistant"))) return false;
      const { answersPerDay, dollarsPerMonth } =
        await featureConfig("websiteAssistant");
      return (
        (await readCount(dayId(now).id)) < answersPerDay &&
        (await isWithinBudget(["websiteAssistant"], dollarsPerMonth))
      );
    });
  } catch (error) {
    console.error("ASSISTANT_STATUS_NOT_READ", error);
  }
  status = { value, at: now };
  return value;
}
