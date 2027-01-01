import { useState } from "react";
import { useWorkOnImportMutation } from "@com.synergy/frontend-backend-dashboard/api/imports";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useImportUpload } from "../imports/useImportUpload";
import type { NewFiles } from "./useFiles";

export interface ListUpload {
  /** This person may take lists over, and some files wait. */
  isPossible: boolean;
  isBusy: boolean;
  /** Null: not uploading. */
  percent: number | null;
  problem: string | null;
  start: () => Promise<void>;
}

/** Rounds until a file is open; larger ones go on without this window. */
const ROUNDS = 20;

/**
 * Files that wait outside of an Anfrage become a new import. Nothing of them
 * is stored in the lists of the company by that.
 */
export function useListUpload(
  files: NewFiles,
  onReady: (importId: string) => void
): ListUpload {
  const { isOn } = useFeatures();
  const { isAdmin } = useAccess();
  const { bring, percent, problem } = useImportUpload();
  const [work] = useWorkOnImportMutation();
  const [isBusy, setIsBusy] = useState(false);
  const start = async () => {
    const waiting = files.waiting();
    if (isBusy || !waiting.files.length) return;
    setIsBusy(true);
    try {
      const id = await bring(waiting.files);
      if (!id) return;
      waiting.leave();
      // On its page an import is opened by the page; here it is done here.
      for (let round = 0; round < ROUNDS; round++) {
        const answer = await work(id);
        if (answer.data?.data.state !== "opening") break;
      }
      onReady(id);
    } finally {
      setIsBusy(false);
    }
  };
  return {
    isPossible:
      isAdmin &&
      isOn("dataImport") &&
      files.list.some(({ state }) => state === "waiting"),
    isBusy,
    percent,
    problem,
    start,
  };
}
