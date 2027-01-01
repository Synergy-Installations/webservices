import AssistantChat from "../db/models/assistantChat";
import AssistantPastChat from "../db/models/assistantPastChat";
import AssistantUpload from "../db/models/assistantUpload";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** Conversations about an Anfrage and files not yet sorted go with it. */
export const ASSISTANT_DELETION: readonly DeletionStep[] = [
  deleteBy(AssistantChat),
  deleteBy(AssistantPastChat),
  deleteBy(AssistantUpload),
];
