import { NextRequest } from "next/server";
import {
  answerSource,
  namesIn,
  parseRequestAnswer,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import {
  answerRequest,
  findRequest,
  noteRequested,
  releaseRequest,
  sendRequest,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequestStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { recordChanges } from "../../../../../_audit";
import { json } from "../../../../../_auth";
import { badRequest, readJsonBody } from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import {
  customerOf,
  openRequests,
  recordRequest,
  requestFailed,
} from "../../_requests";
import { projectRoute } from "../../../../../_company";

export const maxDuration = 60;

/**
 * { action: "release", revision, confirmed } → „Freigeben“; if the name of
 * the customer stands in it, only with `confirmed`.
 * { action: "send" } → the mail; { action: "markSent" } → asked in the portal
 * or on the phone; { action: "answer", asOf, note, prices } → enters prices.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; requestId: string } }
) {
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const { action } = body;
  const opened = await openRequests(
    req,
    params.id,
    action === "answer" ? "write" : "release",
    params.requestId
  );
  if ("error" in opened) return opened.error;
  const { ctx } = opened.gate;
  const key = { submitId: params.id, requestId: params.requestId };
  const by = personAuthor(ctx);
  try {
    const before = await findRequest(key);
    switch (action) {
      case "release": {
        if (typeof body.revision !== "number") return badRequest();
        const names = namesIn(before, await customerOf(params.id));
        if (names.length && body.confirmed !== true) {
          return json(
            {
              success: false,
              code: "CUSTOMER_NAMED",
              error: `Im Text steht etwas vom Kunden: ${names.map((name) => `„${name}“`).join(", ")}. Soll der Händler das lesen?`,
            },
            409
          );
        }
        const request = await releaseRequest(
          key,
          body.revision,
          by,
          await isFeatureOn("releaseSecondPerson")
        );
        await recordRequest(ctx, request, before.release);
        return json({ success: true, data: request });
      }
      case "send":
      case "markSent": {
        const request =
          action === "send"
            ? await sendRequest(key, by)
            : await noteRequested(key, by);
        await recordRequest(ctx, request, before.release);
        return json({ success: true, data: request });
      }
      case "answer": {
        const parsed = parseRequestAnswer(body, before.lines);
        if ("errors" in parsed) {
          return refuse(parsed.errors, parsed.errors.prices);
        }
        const { request, pricesEntered } = await answerRequest(
          key,
          parsed.value
        );
        await recordChanges(
          ctx,
          {
            entityType: "partner",
            entityId: request.partnerId,
            submitId: request.submitId,
          },
          "update",
          "value",
          request.lines.map(({ id, name }) => {
            const old = before.answer?.prices[id];
            const now = parsed.value.prices[id];
            return {
              key: name,
              before: old === undefined ? null : formatCents(old),
              after: now === undefined ? null : formatCents(now),
            };
          }),
          answerSource(request.partnerName)
        );
        return json({ success: true, data: request, pricesEntered });
      }
      default:
        return badRequest();
    }
  } catch (error) {
    return requestFailed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "mail" });
