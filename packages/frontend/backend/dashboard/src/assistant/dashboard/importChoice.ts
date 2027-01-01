/**
 * The button that brings files waiting in the browser to a new import — pure,
 * for the tool that offers it and the window that shows it.
 */
import type { AssistantCard } from "../events";

export const IMPORT_FILES = "importFiles";

export const isImportCard = ({ kind }: AssistantCard): boolean =>
  kind === IMPORT_FILES;
