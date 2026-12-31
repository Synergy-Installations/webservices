import AssistantChat from "../db/models/assistantChat";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** Conversations with the assistant about an Anfrage go with it. */
export const ASSISTANT_DELETION: readonly DeletionStep[] = [
  deleteBy(AssistantChat),
];
