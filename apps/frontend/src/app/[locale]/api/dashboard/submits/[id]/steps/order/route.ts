import { NextRequest } from "next/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  canManageOrder,
  canReadAllSubmitContent,
} from "@com.synergy/frontend-backend-dashboard/access";
import { stepPlaces } from "@com.synergy/frontend-backend-dashboard/orders/stepOrder";
import { json } from "../../../../_auth";
import {
  failed,
  forbidden,
  openSubmitForWrite,
  readJsonBody,
} from "../../../../_submitWrite";
import { projectRoute } from "../../../../_company";

/**
 * The order of all steps in one call: { stepIds: [...] }. Only for who sees
 * every step — in a shorter list a step would land in the wrong place.
 */
async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  if (
    !canReadAllSubmitContent(gate.ctx, "steps") ||
    !canManageOrder(gate.ctx, gate.submit)
  ) {
    return forbidden("Schritte verschieben darf nur das Büro.");
  }
  try {
    const body = (await readJsonBody(req)) as { stepIds?: unknown } | null;
    const existing = await Step.find({ submitId: gate.submitId }, "_id").lean<
      { _id: unknown }[]
    >();
    const places = stepPlaces(
      body?.stepIds,
      existing.map((step) => String(step._id))
    );
    if (!places) {
      return json(
        {
          success: false,
          error:
            "Die Schritte haben sich gerade geändert. Bitte noch einmal versuchen.",
        },
        409
      );
    }
    await Step.bulkWrite(
      places.map(({ id, order }) => ({
        updateOne: {
          filter: { _id: id, submitId: gate.submitId },
          update: { $set: { order } },
        },
      }))
    );
    return json({ success: true, data: { stepIds: places.map((p) => p.id) } });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = projectRoute(handlePut);
