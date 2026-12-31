import { NextRequest } from "next/server";
import { isFeatureKey, isFeatureOf, parseFeatureGroup } from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  readFeatures,
  saveFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json, requireAdmin } from "../../_auth";
import { failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";
import { companyRoute } from "../../_company";

/** Which functions are on, with their values. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await readFeatures() });
  } catch (error) {
    return failed(error);
  }
}

/** Saves one group ({ group, features }); see parseFeatureGroup. */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const parsed = parseFeatureGroup(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  const foreign = Object.keys(parsed.values).filter(
    (key) => isFeatureKey(key) && !isFeatureOf(key, gate.ctx.company.id)
  );
  if (foreign.length) {
    return refuse(
      Object.fromEntries(
        foreign.map((key) => [key, "Das schaltet nur der Betreiber."])
      )
    );
  }
  try {
    const changes = await saveFeatures(parsed.values);
    await recordSettings(gate.ctx, "features", changes);
    return json({ success: true, data: await readFeatures() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
