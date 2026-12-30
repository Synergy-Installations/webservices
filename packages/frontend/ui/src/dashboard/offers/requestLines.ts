/** Lines somebody can ask dealers for. Pure. */
import type { MaterialLine } from "@com.synergy/frontend-backend-dashboard/material/billOfMaterials";
import type { RequestLine } from "@com.synergy/frontend-backend-dashboard/material/materialRequest";
import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";

/** Material of an offer; work and driving nobody buys at a dealer. */
export const linesOfOffer = (
  offer: Pick<Offer, "content"> | null
): RequestLine[] =>
  (offer?.content.lines ?? [])
    .filter(({ group }) => group === "material" || group === "smallParts")
    .map((line) => ({
      id: line.id,
      articleId: line.articleId,
      name: line.type || line.description,
      quantity: line.quantity,
      unit: line.unit,
      group: line.group,
    }));

export const linesOfMaterial = (
  material: readonly (MaterialLine & { _id: string })[]
): RequestLine[] =>
  material.map((line) => ({
    id: `material:${line._id}`,
    articleId: line.articleId,
    name: line.name,
    quantity: line.quantity,
    unit: line.unit,
    group: "material",
  }));
