import { NextRequest } from "next/server";
import {
  exportPage,
  workOnExport,
} from "@com.synergy/frontend-backend-dashboard/companies/dataExportStore";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { failed } from "../../../_submitWrite";
import { requireOwnAdmin } from "../_data";

export const maxDuration = 60;

/**
 * Packs the next piece of the data that was asked for. The open page calls
 * it until everything is there.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireOwnAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    await workOnExport(32_000);
    return json({ success: true, data: await exportPage() });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
