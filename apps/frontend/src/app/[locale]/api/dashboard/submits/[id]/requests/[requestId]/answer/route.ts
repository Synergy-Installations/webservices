import { NextRequest } from "next/server";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  isSameAnswer,
  parseAnswer,
} from "@com.synergy/frontend-backend-dashboard/requests/request";
import { reserveDay } from "@com.synergy/frontend-backend-dashboard/requests/pickDay";
import {
  deliver,
  RequestProblem,
} from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import {
  isAsked,
  mayHandOver,
} from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { projectRoute } from "../../../../../_company";
import {
  answerWithRequests,
  customersIn,
  openRequest,
  requestFailed,
} from "../../../../../_requests";
import {
  badRequest,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";

/**
 * { text } or { files: [filePath, …] }: hands it over. Only files this
 * person has uploaded for it count, and those of the answer before.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; requestId: string } }
) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  const { gate, reader, request } = opened;
  if (!isAsked(request, reader)) return forbidden();
  const body = await readJsonBody(req);
  try {
    const isMine = mayHandOver(request, reader);
    if (!isMine) {
      throw new RequestProblem(
        request.state === "accepted"
          ? "Das ist schon angenommen."
          : request.state === "answered"
            ? "Das hat schon jemand anderer abgegeben."
            : "Das wird nicht mehr gebraucht."
      );
    }
    const parsed = parseAnswer(
      request,
      isObject(body) ? body : {},
      [
        ...(request.answer?.files ?? []),
        ...request.drafts
          .filter(({ byUserId }) => byUserId === reader.dbUserId)
          .map(({ byUserId: _byUserId, ...file }) => file),
      ],
      todayInVienna()
    );
    if ("error" in parsed) return badRequest(parsed.error);
    const isAgain =
      request.state === "answered" &&
      isSameAnswer(request.answer, parsed.value);
    const picked =
      request.reserves && !isAgain
        ? await reserveDay(gate.submitId, parsed.value.text, gate.ctx)
        : null;
    try {
      await deliver(request, parsed.value, {
        byUserId: reader.dbUserId,
        customerIds: await customersIn(gate),
      });
    } catch (error) {
      await picked?.undo();
      throw error;
    }
    await picked?.tell();
    return await answerWithRequests(gate);
  } catch (error) {
    return requestFailed(error);
  }
}

export const POST = projectRoute(handlePost);
