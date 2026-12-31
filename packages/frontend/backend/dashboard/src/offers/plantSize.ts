/** The size of the plant as an offer says it. Pure. */
import type { OfferContent } from "./offer";

/**
 * What it was calculated with. An offer written by hand says it in the lines
 * that are counted in kWp; if they differ, nobody can tell which one it is.
 * 0: the offer does not say.
 */
export function offerKwp({
  calculation,
  lines,
}: Pick<OfferContent, "calculation" | "lines">): number {
  if (calculation?.kwp) return calculation.kwp;
  const sizes = new Set(
    lines.flatMap(({ unit, quantity }) =>
      unit === "kwp" && quantity > 0 ? [quantity] : []
    )
  );
  return sizes.size === 1 ? Array.from(sizes)[0] : 0;
}
