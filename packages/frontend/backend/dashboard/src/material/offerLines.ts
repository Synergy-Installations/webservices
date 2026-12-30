import { isFeatureOn } from "../platform/featureStore";
import type { MaterialLine } from "./billOfMaterials";
import { materialFromAcceptedOffer } from "./billOfMaterialsStore";

/**
 * What the accepted offer of an Anfrage brings for the material list; empty
 * without one, or while offers are switched off. Server only.
 */
export const offerLines = async (submitId: string): Promise<MaterialLine[]> =>
  (await isFeatureOn("offers")) ? materialFromAcceptedOffer(submitId) : [];
