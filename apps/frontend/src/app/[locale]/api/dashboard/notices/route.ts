import { NextRequest } from "next/server";
import { listNotices } from "@com.synergy/frontend-backend-dashboard/daily/noticeStore";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { failed } from "../_submitWrite";
import { openNotices } from "./_notices";

/** What stands behind the bell of this person. */
async function handleGet(req: NextRequest) {
  const gate = await openNotices(req);
  if ("error" in gate) return gate.error;
  try {
    return json({
      success: true,
      data: await listNotices(gate.ctx.dbUserId, await gate.readable()),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
