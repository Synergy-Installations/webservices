import ExtraService from "../db/models/extraService";
import WorkTime from "../db/models/workTime";
import { deleteBy, DeletionStep } from "../platform/deletionStep";

/**
 * Tasks and extra work of an Anfrage that go when it is deleted.
 * Add with `deleteBy(Model)`.
 */
export const ORDER_DELETION: readonly DeletionStep[] = [
  deleteBy(ExtraService),
  deleteBy(WorkTime),
];
