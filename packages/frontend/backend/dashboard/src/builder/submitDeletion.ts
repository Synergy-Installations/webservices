import CustomValues from "../db/models/customValues";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/** What „Eigene Felder“ hold about an Anfrage. */
export const BUILDER_DELETION: readonly DeletionStep[] = [
  deleteBy(CustomValues),
];
