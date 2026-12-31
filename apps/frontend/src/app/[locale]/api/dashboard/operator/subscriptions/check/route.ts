import { NextRequest } from "next/server";
import {
  fetchEvents,
  runDaily,
} from "@com.synergy/frontend-backend-dashboard/billing/billingRuns";
import { billingGateway } from "@com.synergy/frontend-backend-dashboard/billing/currentGateway";
import { addDays } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { json } from "../../../_auth";
import {
  billingFailed,
  openOperatorBilling,
  readBody,
} from "../../../_billing";
import { operatorRoute } from "../../../_company";

export const maxDuration = 60;

/**
 * What otherwise happens by itself, now. `{ what: "events" }` fetches the
 * messages of the last two days from the payment service, `{ what: "all" }`
 * does what the daily run does.
 */
async function handlePost(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    if ((await readBody(req)).what === "events") {
      const gateway = await billingGateway();
      const events = gateway
        ? await fetchEvents(gateway, addDays(new Date(), -2))
        : null;
      return json({ success: true, data: { events } });
    }
    return json({ success: true, data: { run: await runDaily() } });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = operatorRoute(handlePost);
