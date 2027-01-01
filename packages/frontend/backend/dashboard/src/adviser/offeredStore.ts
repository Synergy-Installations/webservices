/**
 * Which products of the Berater fit what the company offers. Server only.
 * The website asks as well, so this answers with names of products and
 * switches and with nothing else.
 */
import { loadSetup } from "../builder/setupStore";
import type { FeatureStates } from "../platform/features";
import { loadFeatures } from "../platform/featureStore";
import { offeredProducts } from "./offered";
import { ADVISER_PRODUCTS, type AdviserProduct, GOAL_FEATURES } from "./topics";

/** The same for switches that are known already. */
export const offeredWith = async (
  features: FeatureStates
): Promise<AdviserProduct[] | null> =>
  features.services.active
    ? offeredProducts((await loadSetup("services")).services)
    : null;

/** Null while „Leistungen“ is off: then only the switches count. */
export const loadOffered = async (): Promise<AdviserProduct[] | null> =>
  offeredWith(await loadFeatures());

/** The switches, as if those for what nobody offers were off. */
export async function loadVisitorFeatures(): Promise<FeatureStates> {
  const features = await loadFeatures();
  const offered = await offeredWith(features);
  if (!offered) return features;
  const hidden = ADVISER_PRODUCTS.filter(
    (product) => !offered.includes(product)
  ).map((product) => GOAL_FEATURES[product]);
  return hidden.reduce(
    (states, key) => ({ ...states, [key]: { ...states[key], active: false } }),
    features
  );
}
