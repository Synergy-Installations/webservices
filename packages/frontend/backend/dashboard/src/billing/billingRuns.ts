/**
 * What happens to subscriptions without anybody clicking: messages of the
 * payment service and the daily run. Server only, needs no frame.
 */
import BillingEvent, {
  type BillingEventInterface,
} from "../db/models/billingEvent";
import SubscriptionModel from "../db/models/subscription";
import { findCompany, listCompanies } from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { isOperatorId } from "../platform/tenant";
import type { BillingGateway, GatewayEvent } from "./gateway";
import { areSubscriptionsOn } from "./limits";
import { connect } from "./planStore";
import { releaseSubscription, settleSubscription } from "./subscriptionSync";

/** Did we do something about it, or was there nothing to do? */
export type EventResult = "done" | "known" | "foreign" | "off";

/**
 * A message only says that something happened to a company; what, is asked
 * for. Each counts once, in any order. Throws if it did not work: then the
 * service sends it again.
 */
export async function handleEvent(event: GatewayEvent): Promise<EventResult> {
  await connect();
  const known = await BillingEvent.findOneAndUpdate(
    { eventId: event.id },
    { $setOnInsert: { type: event.type, companyId: event.companyId } },
    { upsert: true, new: false }
  ).lean<BillingEventInterface>();
  if (known?.handledAt) return "known";

  const { companyId } = event;
  // Another website on the same account, e.g. a second sandbox database.
  const company = companyId ? await findCompany(companyId) : null;
  let result: EventResult = "foreign";
  if (company && !isOperatorId(company.id)) {
    if (await areSubscriptionsOn()) {
      await runAsCompany(company.id, () => settleSubscription());
      result = "done";
    } else {
      // Switched on again, the daily run asks for the state anyway.
      result = "off";
    }
  }
  await BillingEvent.updateOne(
    { eventId: event.id },
    { $set: { handledAt: new Date() } }
  );
  return result;
}

/**
 * Asks for messages instead of waiting for them: if the address was not
 * reachable, or on a computer nobody can reach. Goes the same way as if they
 * had been sent.
 */
export async function fetchEvents(
  gateway: BillingGateway,
  since: Date
): Promise<Record<EventResult | "failed", number>> {
  const counts = { done: 0, known: 0, foreign: 0, off: 0, failed: 0 };
  for (const event of await gateway.listEvents(since)) {
    try {
      counts[await handleEvent(event)]++;
    } catch (error) {
      console.error("BILLING_EVENT_FAILED", event.type, error);
      counts.failed++;
    }
  }
  return counts;
}

export interface DailyResult {
  settled: number;
  failed: number;
  /** Not this time any more; they are the first tomorrow. */
  left: number;
}

/**
 * Once a day for every company, whoever waited longest first. Stops before
 * the server does.
 */
export async function runDaily(budgetMs = 45_000): Promise<DailyResult> {
  const start = Date.now();
  await connect();
  const isOn = await areSubscriptionsOn();
  const [companies, seen] = await Promise.all([
    listCompanies(),
    acrossCompanies("subscriptions", () =>
      SubscriptionModel.find({}, "tenantId settledAt").lean<
        { tenantId: string; settledAt: Date | null }[]
      >()
    ),
  ]);
  const settledAt = new Map(
    seen.map((entry) => [entry.tenantId, entry.settledAt?.getTime() ?? 0])
  );
  const waiting = companies
    // Switched off, only those matter that this may have locked once.
    .filter(({ id }) => !isOperatorId(id) && (isOn || settledAt.has(id)))
    .sort((a, b) => (settledAt.get(a.id) ?? 0) - (settledAt.get(b.id) ?? 0));

  const result: DailyResult = { settled: 0, failed: 0, left: 0 };
  for (const [index, { id }] of Array.from(waiting.entries())) {
    if (Date.now() - start > budgetMs) {
      result.left = waiting.length - index;
      break;
    }
    try {
      await runAsCompany(id, async () => {
        if (isOn) await settleSubscription({ daily: true });
        else await releaseSubscription();
      });
      result.settled++;
    } catch (error) {
      console.error("SUBSCRIPTION_NOT_SETTLED", id, error);
      result.failed++;
    }
  }
  // New versions of the terms: who was not told when they were published.
  if (isOn) {
    try {
      const { tellCompanies } = await import("../companies/legalStore");
      await tellCompanies(Math.max(0, budgetMs - (Date.now() - start)));
    } catch (error) {
      console.error("LEGAL_TEXTS_NOT_TOLD", error);
    }
  }
  // „Daten mitnehmen“: what nobody finished, and packages that are over.
  try {
    const { workEverywhere } = await import("../companies/dataExportStore");
    await workEverywhere(Math.max(0, budgetMs - (Date.now() - start)));
  } catch (error) {
    console.error("DATA_EXPORTS_NOT_WORKED_ON", error);
  }
  return result;
}
