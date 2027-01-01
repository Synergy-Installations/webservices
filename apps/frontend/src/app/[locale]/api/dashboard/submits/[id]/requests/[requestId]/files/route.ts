import { NextRequest } from "next/server";
import {
  isImageFile,
  isUploadOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { takesFiles } from "@com.synergy/frontend-backend-dashboard/requests/request";
import {
  addDraft,
  dropDraft,
} from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { isAsked } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { sanitizeStoredFile } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { projectRoute } from "../../../../../_company";
import {
  answerWithRequests,
  openRequest,
  requestFailed,
} from "../../../../../_requests";
import {
  badRequest,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";

type Params = { params: { id: string; requestId: string } };

/**
 * A file that was uploaded for it. It waits here until it is handed over, so
 * a closed page or a lost connection loses nothing.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  const { gate, reader, request } = opened;
  if (!isAsked(request, reader)) return forbidden();
  const body = await readJsonBody(req);
  const file = sanitizeStoredFile(isObject(body) ? body.file : null);
  if (
    !takesFiles(request.kind) ||
    !file ||
    !isUploadOfSubmit(file.filePath, gate.submitId) ||
    (request.kind === "photo" && !isImageFile(file))
  ) {
    return badRequest();
  }
  try {
    await addDraft(request, {
      name: file.name,
      filePath: file.filePath,
      size: file.size,
      type: file.type,
      createdAt: new Date(),
      byUserId: reader.dbUserId,
    });
    return await answerWithRequests(gate, {}, 201);
  } catch (error) {
    return requestFailed(error);
  }
}

/** { filePath }: an own file that is not handed over yet. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  const { gate, reader, request } = opened;
  const body = await readJsonBody(req);
  const filePath = isObject(body) ? readText(body.filePath) : "";
  if (!filePath) return badRequest();
  try {
    await dropDraft(request, filePath, reader.dbUserId);
    return await answerWithRequests(gate);
  } catch (error) {
    return requestFailed(error);
  }
}

export const POST = projectRoute(handlePost);
export const DELETE = projectRoute(handleDelete);
