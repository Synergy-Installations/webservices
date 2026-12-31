/** What „Alltag“ stores for an Anfrage and goes with it. Server only. */
import NoticeModel from "../db/models/notice";
import SearchEntryModel from "../db/models/searchEntry";
import TaskModel from "../db/models/task";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

export const DAILY_DELETION: readonly DeletionStep[] = [
  deleteBy(SearchEntryModel),
  deleteBy(TaskModel),
  deleteBy(NoticeModel),
];
