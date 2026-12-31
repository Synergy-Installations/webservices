import { NextRequest } from "next/server";
import {
  cancelSubscription,
  undoCancel,
} from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { billingFailed, openSubscription, readBody } from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

const handle =
  (cancel: boolean) =>
  async (req: NextRequest): Promise<Response> => {
    const gate = await openSubscription(req);
    if ("error" in gate) return gate.error;
    try {
      const subscription = cancel
        ? await cancelSubscription((await readBody(req)).reason)
        : await undoCancel();
      await recordChanges(
        gate.ctx,
        { entityType: "subscription", entityId: String(subscription._id) },
        "update",
        "value",
        [
          {
            key: "Gekündigt",
            before: cancel ? "Nein" : "Ja",
            after: cancel ? "Ja" : "Nein",
          },
        ],
        "Abo"
      );
      return json({ success: true, data: null });
    } catch (error) {
      return billingFailed(error);
    }
  };

/** `{ reason }`, which may stay empty. Ends with what is paid already. */
const handlePost = handle(true);
/** Takes it back, up to the last day. */
const handleDelete = handle(false);

export const POST = companyRoute(handlePost, { inReadOnly: true });
export const DELETE = companyRoute(handleDelete, { inReadOnly: true });
