import FileRemoval from "../db/models/fileRemoval";
import type { DeletionStep } from "../platform/deletionStep";
import { askForAnswerRemoval, askForProjectRemoval } from "./fileRemoval";

/**
 * The files of an Anfrage. Only written down here: the storage is no part of
 * the transaction, so the nightly task takes them away.
 */
export const FILE_DELETION: readonly DeletionStep[] = [
  {
    model: FileRemoval.modelName,
    run: async (submitId, session) => {
      await askForProjectRemoval(String(submitId), session);
      await askForAnswerRemoval(String(submitId), session);
    },
  },
];
