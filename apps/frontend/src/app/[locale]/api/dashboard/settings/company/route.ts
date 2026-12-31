import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  companyChanges,
  parseCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/company";
import {
  loadCompany,
  saveCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import { json, requireAdmin } from "../../_auth";
import { failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";
import { companyRoute } from "../../_company";

/** Letterhead and footer of the PDFs. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await loadCompany() });
  } catch (error) {
    return failed(error);
  }
}

async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const parsed = parseCompany(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const changes = await withHistory("company", gate.ctx.dbUserId, async () =>
      companyChanges(await saveCompany(parsed.value), parsed.value)
    );
    await recordSettings(gate.ctx, "company", changes);
    return json({ success: true, data: await loadCompany() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
