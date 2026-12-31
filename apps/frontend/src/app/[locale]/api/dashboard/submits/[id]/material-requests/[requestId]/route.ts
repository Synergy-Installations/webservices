import { NextRequest } from "next/server";
import { parseRequestDraft } from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import {
  deleteRequest,
  saveRequest,
} from "@com.synergy/frontend-backend-dashboard/material/materialRequestStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../../_auth";
import { badRequest, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../partners/_prices";
import { openRequests, requestFailed } from "../_requests";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; requestId: string } };

/** Saves a draft: { revision, lines, text }. */
async function handlePut(req: NextRequest, { params }: Params) {
  const opened = await openRequests(req, params.id, "write", params.requestId);
  if ("error" in opened) return opened.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.revision !== "number") {
    return badRequest();
  }
  const parsed = parseRequestDraft(body);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    return json({
      success: true,
      data: await saveRequest(
        { submitId: params.id, requestId: params.requestId },
        body.revision,
        parsed.value,
        personAuthor(opened.gate.ctx)
      ),
    });
  } catch (error) {
    return requestFailed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  const opened = await openRequests(req, params.id, "write", params.requestId);
  if ("error" in opened) return opened.error;
  try {
    await deleteRequest({ submitId: params.id, requestId: params.requestId });
    return json({ success: true, data: null });
  } catch (error) {
    return requestFailed(error);
  }
}

export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
