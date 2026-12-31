import { NextRequest } from "next/server";
import {
  colorChanges,
  parseColors,
} from "@com.synergy/frontend-backend-dashboard/companies/look";
import {
  loadLook,
  saveColors,
} from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";

/** Logo and colours of the company. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await loadLook() });
  } catch (error) {
    return failed(error);
  }
}

/** `{ color, accentColor }`, "" for the standard. The logo is next door. */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const parsed = parseColors(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const before = await saveColors(parsed.value);
    await recordSettings(gate.ctx, "look", colorChanges(before, parsed.value));
    return json({ success: true, data: await loadLook() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
