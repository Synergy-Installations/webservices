import FileAccess from "../db/models/fileAccess";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/**
 * What is stored about the messages and files of an Anfrage and goes when it
 * is deleted. Add with `deleteBy(Model)`.
 */
export const MESSAGE_DELETION: readonly DeletionStep[] = [deleteBy(FileAccess)];
