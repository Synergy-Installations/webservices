/**
 * What the Berater talks about in a company with „Leistungen“: only what the
 * company offers. Sanierung and Stromtarif are advice and no service, so
 * they stay with their own switches. Pure.
 */
import type { Service } from "../services/definition";
import type { ShippedKey } from "../services/shipped";
import { ADVISER_PRODUCTS, type AdviserProduct } from "./topics";

const SERVICE_OF: Partial<Record<AdviserProduct, ShippedKey>> = {
  "heat-pump": "waermepumpe",
  storage: "speicher",
};

export const offeredProducts = (
  services: readonly Pick<Service, "key" | "origin" | "isOn">[]
): AdviserProduct[] =>
  ADVISER_PRODUCTS.filter((product) => {
    const needed = SERVICE_OF[product];
    return (
      !needed ||
      services.some(
        ({ key, origin, isOn }) => isOn && (origin || key) === needed
      )
    );
  });

/** Funding with only these products; gone if none of them is left. */
export const fundingFor = <T extends { products: readonly AdviserProduct[] }>(
  entries: readonly T[],
  /** Null: „Leistungen“ is off, everything counts. */
  offered: readonly AdviserProduct[] | null
): T[] =>
  offered
    ? entries
        .map((entry) => ({
          ...entry,
          products: entry.products.filter((product) =>
            offered.includes(product)
          ),
        }))
        .filter(({ products }) => products.length > 0)
    : [...entries];
