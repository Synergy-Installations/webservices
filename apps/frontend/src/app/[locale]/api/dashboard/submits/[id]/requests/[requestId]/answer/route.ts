import { NextRequest } from "next/server";
import { currentLanguage } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  isSameAnswer,
  parseAnswer,
  type RequestFile,
  type StoredRequest,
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
import { sanitizeStoredFile } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { projectRoute } from "../../../../../_company";
import {
  answerWithRequests,
  customersIn,
  FILE_TAKEN,
  fitsInto,
  isFreeFor,
  openRequest,
  requestFailed,
} from "../../../../../_requests";
import {
  badRequest,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";

/** A file that lies in the project, and was not uploaded for this. */
function readAdded(
  request: StoredRequest,
  submitId: string,
  { add }: Record<string, unknown>
): RequestFile[] | null {
  if (add === undefined) return [];
  const file = sanitizeStoredFile(add);
  return file && fitsInto(request, submitId, file)
    ? [
        {
          name: file.name,
          filePath: file.filePath,
          size: file.size,
          type: file.type,
          createdAt: new Date(),
        },
      ]
    : null;
}

/**
 * { text } or { files: [filePath, …] }: hands it over. Only files this
 * person has uploaded for it count, and those of the answer before. Or
 * { add: file }, from the assistant: one more, besides what is there.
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
    const drafts = request.drafts
      .filter(({ byUserId }) => byUserId === reader.dbUserId)
      .map(({ byUserId: _byUserId, ...file }) => file);
    const before = request.answer?.files ?? [];
    const added = isObject(body) ? readAdded(request, gate.submitId, body) : [];
    if (!added) return badRequest();
    for (const { filePath } of added) {
      if (!(await isFreeFor(request, reader, filePath))) {
        return badRequest(FILE_TAKEN);
      }
    }
    // „Noch ein Foto“: what is there already stays, unless it was refused.
    const extended = added.length
      ? [...(request.state === "answered" ? before : []), ...drafts, ...added]
      : null;
    const parsed = parseAnswer(
      request,
      extended
        ? {
            text: request.answer?.text,
            files: extended.map(({ filePath }) => filePath),
          }
        : body,
      [...before, ...drafts, ...added],
      todayInVienna(),
      currentLanguage()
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
