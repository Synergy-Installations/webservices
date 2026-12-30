import BillOfMaterials from "../db/models/billOfMaterials";
import MaterialRequest from "../db/models/materialRequest";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/** Material of an Anfrage that goes when the Anfrage is deleted. */
export const MATERIAL_DELETION: readonly DeletionStep[] = [
  deleteBy(BillOfMaterials),
  deleteBy(MaterialRequest),
];
