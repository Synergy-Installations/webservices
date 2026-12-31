import AssistantChat from "../db/models/assistantChat";
import AssistantUpload from "../db/models/assistantUpload";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** Conversations about an Anfrage and files not yet sorted go with it. */
export const ASSISTANT_DELETION: readonly DeletionStep[] = [
  deleteBy(AssistantChat),
  deleteBy(AssistantUpload),
];
