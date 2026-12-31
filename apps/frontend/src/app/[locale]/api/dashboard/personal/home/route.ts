import { NextRequest } from "next/server";
import { saveOwnHome } from "@com.synergy/frontend-backend-dashboard/builder/arrangement";
import { readList } from "@com.synergy/frontend-backend-dashboard/builder/lists";
import { json, requireUser } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";

/** The start page as this person wants it ({ order, hidden }). */
async function handlePut(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("menuEditor");
  if (off) return off;
  try {
    const { order, hidden } = readList(await readJsonBody(req), "home");
    return json({
      success: true,
      data: await saveOwnHome(gate.ctx.dbUserId, { order, hidden, names: {} }),
    });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut);
