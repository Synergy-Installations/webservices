import { NextRequest } from "next/server";
import {
  readSimulation,
  simulateDays,
  simulatePayment,
} from "@com.synergy/frontend-backend-dashboard/billing/simulatedGateway";
import { billingGateway } from "@com.synergy/frontend-backend-dashboard/billing/currentGateway";
import { json } from "../../_auth";
import { billingFailed, openSubscription, readBody } from "../../_billing";
import { companyRoute } from "../../_company";
import { badRequest, notFound } from "../../_submitWrite";

/** Only where the simulated service runs, so never on the website. */
const isSimulated = async () => (await billingGateway())?.mode === "simulated";

async function handleGet(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    if (!(await isSimulated())) return notFound();
    return json({ success: true, data: await readSimulation() });
  } catch (error) {
    return billingFailed(error);
  }
}

/** `{ works }`: pay or refuse; `{ days }`: move the time forward. */
async function handlePost(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    if (!(await isSimulated()) || !(await readSimulation())) return notFound();
    const { works, days } = await readBody(req);
    if (typeof works === "boolean") await simulatePayment(works);
    else if (
      typeof days === "number" &&
      Number.isInteger(days) &&
      days > 0 &&
      days <= 400
    ) {
      await simulateDays(days);
    } else return badRequest();
    return json({ success: true, data: await readSimulation() });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { inReadOnly: true });
