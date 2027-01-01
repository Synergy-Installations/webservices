import { NextRequest } from "next/server";
import { ClaudeError } from "@com.synergy/frontend-backend-dashboard/ai/askClaude";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  checkPhoto,
  readCheckPicture,
} from "@com.synergy/frontend-backend-dashboard/requests/photoCheck";
import { noteHint } from "@com.synergy/frontend-backend-dashboard/requests/requestStore";
import { isAsked } from "@com.synergy/frontend-backend-dashboard/requests/requestView";
import { json } from "../../../../../_auth";
import { projectRoute } from "../../../../../_company";
import { requireFeature } from "../../../../../_features";
import { openRequest, requestFailed } from "../../../../../_requests";
import {
  badRequest,
  forbidden,
  readJsonBody,
} from "../../../../../_submitWrite";

export const maxDuration = 60;

/**
 * { filePath, picture }: a small copy of an own photo that is not handed
 * over yet. Answers with a hint; without one the photo can be sent anyway.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; requestId: string } }
) {
  const opened = await openRequest(req, params);
  if ("error" in opened) return opened.error;
  const { reader, request } = opened;
  if (!isAsked(request, reader)) return forbidden();
  const off = await requireFeature("requestPhotoCheck");
  if (off) return off;
  const body = await readJsonBody(req);
  const filePath = isObject(body) ? readText(body.filePath) : "";
  const picture = readCheckPicture(isObject(body) ? body.picture : null);
  const isOwn = request.drafts.some(
    (draft) => draft.filePath === filePath && draft.byUserId === reader.dbUserId
  );
  if (request.kind !== "photo" || !picture || !isOwn) return badRequest();
  try {
    const hint = await checkPhoto(request, picture);
    await noteHint(request, filePath, hint);
    return json({ success: true, data: { hint } });
  } catch (error) {
    if (!(error instanceof ClaudeError)) return requestFailed(error);
    // Nobody is kept from sending a photo by this.
    console.error("REQUEST_PHOTO_NOT_CHECKED", error.reason, error.detail);
    return json({ success: true, data: { hint: null } });
  }
}

export const POST = projectRoute(handlePost, { costs: "ai" });
