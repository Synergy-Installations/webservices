import GuestAssignment from "../db/models/guestAssignment";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/** Kunden und Subfirmen: a job without its project is none. */
export const PORTAL_DELETION: readonly DeletionStep[] = [
  deleteBy(GuestAssignment),
];
