import { NextRequest } from "next/server";
import {
  muteProject,
  projectNames,
} from "@com.synergy/frontend-backend-dashboard/daily/noticeStore";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, failed, notFound, readJsonBody } from "../../_submitWrite";
import { openNotices } from "../_notices";

/** { submitId, muted }: only for the person themselves. */
async function handlePost(req: NextRequest) {
  const gate = await openNotices(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || !isDocumentId(body.submitId)) return badRequest();
  const submitId = String(body.submitId);
  try {
    if (!(await projectNames([submitId], await gate.readable())).size) {
      return notFound();
    }
    await muteProject(gate.ctx.dbUserId, submitId, body.muted === true);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
