import ProjectRequest from "../db/models/projectRequest";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/** What was asked for, with the answers. The files go with their folder. */
export const REQUEST_DELETION: readonly DeletionStep[] = [
  deleteBy(ProjectRequest),
];
