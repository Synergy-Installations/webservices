import { NextRequest } from "next/server";
import { readNotices } from "@com.synergy/frontend-backend-dashboard/daily/noticeStore";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { openNotices } from "../_notices";

/** { id } or { all: true }. */
async function handlePost(req: NextRequest) {
  const gate = await openNotices(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  if (body.all !== true && !isDocumentId(body.id)) return badRequest();
  try {
    await readNotices(
      gate.ctx.dbUserId,
      body.all === true ? "all" : { id: String(body.id) }
    );
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
