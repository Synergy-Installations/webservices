import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  clearConfigCache,
  DEFAULT_MONTAGE_CONFIG,
  getConfig,
  saveConfig,
} from "@com.synergy/frontend-backend-dashboard/montageConfig";
import {
  montageSettingsChanges,
  parseMontageSettings,
} from "@com.synergy/frontend-backend-dashboard/montageSettingsForm";
import { json, requireAdmin } from "../../_auth";
import { failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";
import { companyRoute } from "../../_company";

/** The Regelwerk of the Montagekalender, and the standard to go back to. */
async function answer() {
  // As stored now, not as this server remembers it.
  clearConfigCache();
  return json({
    success: true,
    data: { value: await getConfig(), standard: DEFAULT_MONTAGE_CONFIG },
  });
}

async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** Saves the whole Regelwerk. Existing bookings keep their days. */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const parsed = parseMontageSettings(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const changes = await withHistory("montage", gate.ctx.dbUserId, async () =>
      montageSettingsChanges(await saveConfig(parsed.value), parsed.value)
    );
    await recordSettings(gate.ctx, "montage", changes);
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
