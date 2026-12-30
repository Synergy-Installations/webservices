import {
  FeatureKey,
  featureDefinition,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json } from "./_auth";

/**
 * Ends a route whose function is switched off on the settings page. After
 * the login check, before any work:
 *
 *   const off = await requireFeature("offers");
 *   if (off) return off;
 *
 * 404, because for the user the function does not exist; the sentence is for
 * those who still had the page open. Null if it is on.
 */
export async function requireFeature(
  key: FeatureKey
): Promise<Response | null> {
  if (await isFeatureOn(key)) return null;
  return json(
    {
      success: false,
      error: `„${featureDefinition(key).name}“ ist ausgeschaltet.`,
      code: "FEATURE_OFF",
    },
    404
  );
}
