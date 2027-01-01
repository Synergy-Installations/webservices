/** The Stückliste of an Anfrage out of its accepted offer. Server only. */
import BillOfMaterials, {
  BillOfMaterialsInterface,
} from "../db/models/billOfMaterials";
import { dbConnect } from "../db/utils/mongodb";
import { acceptedOffer } from "../offers/offerStore";
import type { MaterialLine } from "./billOfMaterials";
import { linesFromOffer } from "./linesFromOffer";

export async function loadMaterialLines(
  submitId: string
): Promise<(MaterialLine & { _id: string })[]> {
  await dbConnect();
  const doc = await BillOfMaterials.findOne({
    submitId,
  }).lean<BillOfMaterialsInterface>();
  return (doc?.lines ?? []).map((line) => ({
    _id: String(line._id),
    articleId: line.articleId ? String(line.articleId) : null,
    name: line.name,
    quantity: line.quantity,
    unit: line.unit,
    ...(line.service ? { service: line.service } : {}),
    source: line.source,
    assumed: line.assumed,
    asOf: line.asOf,
  }));
}

/** Lines to add to the Stückliste; empty without an accepted offer. */
export async function materialFromAcceptedOffer(
  submitId: string
): Promise<MaterialLine[]> {
  const offer = await acceptedOffer(submitId);
  return offer ? linesFromOffer(offer) : [];
}
