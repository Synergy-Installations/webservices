import type { MaterialLine } from "./billOfMaterials";

/**
 * The lines the accepted offer of an Anfrage brings for the material list;
 * empty if there is none. The list asks here and nowhere else, so the offers
 * only have to fill in this one function.
 */
export async function offerLines(_submitId: string): Promise<MaterialLine[]> {
  return [];
}
