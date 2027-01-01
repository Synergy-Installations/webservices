/**
 * The Stückliste out of an accepted offer: what has to be bought, without a
 * price. Pure; billOfMaterialsStore.ts reads the offer.
 */
import type { Offer } from "../offers/offer";
import { todayInVienna } from "../platform/inputs";
import type { MaterialLine } from "./billOfMaterials";
import { MATERIAL_LIMITS } from "./billOfMaterials";

/**
 * Material and Kleinmaterial of the offer. „Auf Wunsch“ is left out: nobody
 * knows yet whether the customer wants it.
 */
export function linesFromOffer(
  offer: Pick<Offer, "number" | "content" | "release" | "answer">,
  today: string = todayInVienna()
): MaterialLine[] {
  const { answer, number, release } = offer;
  const source = `Angebot ${number ?? ""}${release.version > 1 ? `, Fassung ${release.version}` : ""}`;
  const asOf = answer ? todayInVienna(new Date(answer.at)) : today;
  return offer.content.lines
    .filter(
      (line) =>
        !line.optional &&
        (line.group === "material" || line.group === "smallParts")
    )
    .slice(0, MATERIAL_LIMITS.lines)
    .map((line) => ({
      articleId: line.articleId,
      name: (line.type || line.description).slice(0, MATERIAL_LIMITS.name),
      quantity: line.quantity,
      unit: line.unit,
      ...(line.service ? { service: line.service } : {}),
      source,
      // A line without an article was not chosen from the list yet.
      assumed: line.articleId === null,
      asOf,
    }));
}
