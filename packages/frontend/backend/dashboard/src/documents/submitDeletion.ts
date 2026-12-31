import Acceptance from "../db/models/acceptance";
import HandoverFolder from "../db/models/handoverFolder";
import SignedDocument from "../db/models/signedDocument";
import WorkDocument from "../db/models/workDocument";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/**
 * Papers of an Anfrage that go when it is deleted.
 * Add with `deleteBy(Model)`.
 */
export const DOCUMENT_DELETION: readonly DeletionStep[] = [
  deleteBy(WorkDocument),
  deleteBy(HandoverFolder),
  deleteBy(Acceptance),
  deleteBy(SignedDocument),
];
