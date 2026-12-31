import { NextRequest } from "next/server";
import {
  AccessContext,
  canManageOffers,
  canSeePrices,
} from "@com.synergy/frontend-backend-dashboard/access";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { forbidden } from "../_submitWrite";

/**
 * Everything with Einkaufspreise: partners, articles, Kalkulationswerte.
 * Reading needs `canSeePrices`, writing `canManageOffers`.
 */
export async function openPrices(
  req: NextRequest,
  action: "read" | "write",
  /** One of them has to be on; the first gives the sentence. */
  features: readonly [FeatureKey, ...FeatureKey[]]
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const may =
    action === "read" ? canSeePrices(gate.ctx) : canManageOffers(gate.ctx);
  if (!may) return { error: forbidden() };
  for (const key of features) {
    if (await isFeatureOn(key)) return gate;
  }
  const off = await requireFeature(features[0]);
  return off ? { error: off } : gate;
}

/** 400 with a sentence for each wrong field; what was typed stays there. */
export const refuse = (
  fields: Record<string, string | undefined>,
  error = "Nicht gespeichert. Bitte die markierten Felder prüfen."
) => json({ success: false, error, fields }, 400);
