import { NextRequest } from "next/server";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isViaAssistant } from "@com.synergy/frontend-backend-dashboard/platform/viaAssistant";
import { workingGuests } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  parseRequests,
  type RequestInput,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import { tellAsked } from "@com.synergy/frontend-backend-dashboard/requests/requestNotices";
import { createRequests } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { findPicture } from "@com.synergy/frontend-backend-dashboard/services/pictureStore";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import { projectRoute } from "../../../_company";
import type { OrderGate } from "../../../_order";
import {
  answerWithRequests,
  customersIn,
  openRequests,
  openRequestsToManage,
  requestFailed,
} from "../../../_requests";
import { badRequest, readJsonBody } from "../../../_submitWrite";

async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openRequests(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithRequests(gate);
  } catch (error) {
    return requestFailed(error);
  }
}

/** Does everything a request names belong to this project and company? */
async function whatIsWrong(
  { submitId, submit }: OrderGate,
  customerIds: readonly string[],
  request: RequestInput
): Promise<string | null> {
  const { toUserId, vaultId, picture, reserves } = request;
  if (toUserId) {
    const isIn =
      customerIds.includes(toUserId) ||
      (submit.members ?? []).some(
        ({ userUid, rights }) =>
          toObjectIdString(userUid) === toUserId && rights?.includes("read")
      ) ||
      (await workingGuests(submitId)).has(toUserId);
    if (!isIn) return "Diese Person nimmt am Projekt nicht teil.";
  }
  if (vaultId && !(await Vault.exists({ _id: vaultId, submitId }))) {
    return "Den Ordner gibt es nicht mehr.";
  }
  if (picture && !(await findPicture(picture))) {
    return "Das Beispielbild gibt es nicht mehr.";
  }
  if (reserves && !(await isFeatureOn("bookingHold"))) {
    return "„Termin reservieren“ ist ausgeschaltet.";
  }
  return null;
}

/** { requests: [...] }: the office asks for several things in one go. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openRequestsToManage(req, params.id);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const parsed = parseRequests(
    isObject(body) ? body.requests : null,
    todayInVienna()
  );
  if ("error" in parsed) return badRequest(parsed.error);
  try {
    const customerIds = await customersIn(gate);
    for (const request of parsed.value) {
      const problem = await whatIsWrong(gate, customerIds, request);
      if (problem) return badRequest(problem);
    }
    const made = await createRequests(
      gate.submitId,
      parsed.value.map((request) => ({
        ...request,
        origin: isViaAssistant()
          ? "assistant"
          : request.originKey
            ? "service"
            : "office",
      })),
      gate.ctx.dbUserId
    );
    const told = await tellAsked(made, "asked");
    return await answerWithRequests(gate, { made: made.length, told }, 201);
  } catch (error) {
    return requestFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
export const POST = projectRoute(handlePost, { costs: "mail" });
