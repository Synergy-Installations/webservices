import { NextRequest } from "next/server";
import {
  changePlan,
  dropPlannedChange,
} from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { agreementText } from "@com.synergy/frontend-backend-dashboard/billing/changes";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import {
  billingFailed,
  openSubscription,
  readBody,
  textOf,
} from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

/**
 * Another plan or other persons: `{ planId, interval, persons, at }`, `at`
 * from the quote. `url`: only counts when this is paid.
 */
async function handlePost(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    const { url, timing, before, planName, price, interval } = await changePlan(
      await readBody(req)
    );
    await recordChanges(
      gate.ctx,
      { entityType: "subscription", entityId: String(before._id) },
      "update",
      "value",
      [
        {
          key: url
            ? "Paketwechsel begonnen"
            : timing === "now"
              ? "Paket"
              : "Paket ab der nächsten Rechnung",
          before: textOf(before),
          after: agreementText({ ...price, planName, interval }),
        },
      ],
      "Abo"
    );
    return json({ success: true, data: { url, timing } });
  } catch (error) {
    return billingFailed(error);
  }
}

/** Forgets the change for the end of the period. */
async function handleDelete(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    const subscription = await dropPlannedChange();
    await recordChanges(
      gate.ctx,
      { entityType: "subscription", entityId: String(subscription._id) },
      "update",
      "value",
      [{ key: "Geplanter Paketwechsel", before: "Ja", after: "Nein" }],
      "Abo"
    );
    return json({ success: true, data: null });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
export const DELETE = companyRoute(handleDelete, { inReadOnly: true });
