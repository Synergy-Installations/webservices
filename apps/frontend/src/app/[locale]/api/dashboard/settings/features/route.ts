import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  featureChanges,
  type FeatureKey,
  isFeatureKey,
  isFeatureOf,
  parseFeatureGroup,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { legalProblems } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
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
    // Sent along with its group, but not up to this company.
    const states = await readFeatures();
    const blocked = featureChanges(states, parsed.values).changed.filter(
      (key: FeatureKey) => states[key].blocked
    );
    if (blocked.length) {
      return refuse(
        Object.fromEntries(
          blocked.map((key) => [
            key,
            states[key].blocked === "plan"
              ? "Das ist nicht in Ihrem Abo enthalten."
              : "Das hat der Betreiber festgelegt.",
          ])
        )
      );
    }
    const problems = await legalProblems(states, parsed.values);
    if (Object.keys(problems).length) return refuse(problems);
    const changes = await withHistory("features", gate.ctx.dbUserId, () =>
      saveFeatures(parsed.values)
    );
    await recordSettings(gate.ctx, "features", changes);
    return json({ success: true, data: await readFeatures() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
