import ProcessRun from "../db/models/processRun";
import ProcessStep from "../db/models/processStep";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** What „Abläufe“ did in an Anfrage. What is going on ends with it. */
export const PROCESS_DELETION: readonly DeletionStep[] = [
  deleteBy(ProcessRun),
  deleteBy(ProcessStep),
];
