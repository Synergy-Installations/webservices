import { useMemo, useState, useSyncExternalStore } from "react";
import {
  useDiscardWaitingFileMutation,
  useGetWaitingFilesQuery,
  WAITING_FILES,
} from "@com.synergy/frontend-backend-dashboard/api/assistant";
import { api } from "@com.synergy/frontend-backend-dashboard/api";
import { useAppDispatch } from "@com.synergy/frontend-backend-dashboard/hooks";
import { createFileQueue, type QueuedFile } from "./fileQueue";
import { uploadFile } from "./uploadFile";

/** A line in the list of new files. */
export interface NewFile {
  /** Of the stored file, or the key in the queue. */
  id: string;
  name: string;
  /** stored: uploaded and not yet sorted. */
  state: "stored" | QueuedFile["state"];
  reason?: string;
  /** Goes by itself on this day (ISO), if nobody sorts it. */
  goesAt?: string | null;
}

export interface NewFiles {
  list: readonly NewFile[];
  /** There is a place this person may put files. */
  mayAdd: boolean;
  isUploading: boolean;
  add: (files: readonly File[]) => void;
  discard: (file: NewFile) => void;
  again: (file: NewFile) => void;
  /** Files that wait for an Anfrage; `leave` once they went elsewhere. */
  waiting: () => { files: File[]; leave: () => void };
  /** Files that wait go to this Anfrage. */
  assign: (submitId: string) => void;
  /**
   * What goes along with a question: files that were just added, or with
   * `all` everything that is not sorted. Call `told` when it was asked.
   */
  forQuestion: (all?: boolean) => {
    names: { name: string }[];
    data: Record<string, unknown>;
    told: () => void;
  };
  /** A new conversation begins. */
  forget: () => void;
}

/** New files for the assistant; lives above the pages, like its conversation. */
export function useFiles(submitId: string | null, isShown: boolean): NewFiles {
  const dispatch = useAppDispatch();
  const [queue] = useState(() =>
    createFileQueue({
      upload: uploadFile,
      onArrived: () => void dispatch(api.util.invalidateTags([WAITING_FILES])),
    })
  );
  const queued = useSyncExternalStore(
    queue.subscribe,
    queue.getSnapshot,
    queue.getSnapshot
  );
  const { currentData } = useGetWaitingFilesQuery(submitId ?? "", {
    skip: !submitId || !isShown,
  });
  const [discardStored] = useDiscardWaitingFileMutation();

  return useMemo(() => {
    const stored = (submitId && currentData?.data.files) || [];
    const own = queued.filter((entry) => entry.submitId === submitId);
    const isUploading = own.some(({ state }) => state === "uploading");
    return {
      list: [
        ...stored.map(({ id, name, goesAt }) => ({
          id,
          name,
          goesAt,
          state: "stored" as const,
        })),
        ...own.map(({ key, name, state, reason }) => ({
          id: key,
          name,
          state,
          reason,
        })),
      ],
      // Outside of an Anfrage they only wait; its route decides later.
      mayAdd: submitId ? !!currentData?.data.mayUpload : true,
      isUploading,
      add: (files) => queue.add(submitId, files),
      discard: ({ id, state }) => {
        if (state !== "stored") queue.drop(id);
        else if (submitId) void discardStored({ submitId, id });
      },
      again: ({ id }) => queue.again(id),
      waiting: () => {
        const waiting = queue.waiting();
        return {
          files: waiting.map(({ file }) => file),
          leave: () => waiting.forEach(({ key }) => queue.drop(key)),
        };
      },
      assign: queue.assign,
      forget: queue.forget,
      forQuestion: (all = false) => {
        if (!submitId) {
          const names = own.map(({ name }) => name);
          return {
            names: names.map((name) => ({ name })),
            data: names.length ? { waiting: names } : {},
            told: () => {},
          };
        }
        const waiting = all
          ? stored.map(({ id }) => id).filter((id) => !queue.isTold(id))
          : [];
        const ids = Array.from(
          new Set([...waiting, ...queue.arrivedIn(submitId)])
        );
        const nameOf = new Map(stored.map(({ id, name }) => [id, name]));
        return {
          names: ids.flatMap((id) => {
            const name = nameOf.get(id);
            return name ? [{ name }] : [];
          }),
          data: ids.length ? { files: ids } : {},
          told: () => queue.told(ids),
        };
      },
    };
  }, [currentData, discardStored, queue, queued, submitId]);
}
