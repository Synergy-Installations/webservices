import { NextRequest } from "next/server";
import {
  closedSince,
  missingWords,
  parseClosing,
} from "@com.synergy/frontend-backend-dashboard/closing/closing";
import {
  addClosingEntry,
  readClosing,
} from "@com.synergy/frontend-backend-dashboard/closing/closingStore";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../_audit";
import { NO_ORDER_RIGHT, openOrder } from "../../../_order";
import { badRequest, forbidden, readJsonBody } from "../../../_submitWrite";
import { answerWithClosing, checksOf, closingFailed } from "./_closing";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openOrder(req, params.id, "projectClosing", ["office"]);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithClosing(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

/** { action: "close" | "reopen", revision, reason } */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openOrder(req, params.id, "projectClosing", ["office"]);
  if ("error" in gate) return gate.error;
  if (!gate.mayManage) return forbidden(NO_ORDER_RIGHT);
  const body = await readJsonBody(req);
  if (!isObject(body) || !Number.isInteger(body.revision)) return badRequest();
  try {
    const { submitId, ctx } = gate;
    const [{ entries }, checks] = await Promise.all([
      readClosing(submitId),
      checksOf(submitId),
    ]);
    const isClosed = !!closedSince(entries);
    const parsed = parseClosing(body, {
      isClosed,
      missing: missingWords(checks),
    });
    if ("error" in parsed) return badRequest(parsed.error);
    const { value } = parsed;
    await addClosingEntry(submitId, body.revision as number, {
      ...value,
      at: new Date(),
      by: ctx.dbUserId,
    });
    const words = (closed: boolean) => (closed ? "Abgeschlossen" : "Offen");
    await recordChanges(
      ctx,
      { entityType: "submit", entityId: submitId, submitId },
      "update",
      "value",
      [
        {
          key: "Projekt",
          before: words(isClosed),
          after: `${words(!isClosed)}${value.reason ? `: ${value.reason}` : ""}`,
        },
      ]
    );
    if (!isClosed) {
      await emitEvent("projectClosed", { submitId, byUserId: ctx.dbUserId });
    }
    return await answerWithClosing(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
