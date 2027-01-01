/**
 * Files on their way to the assistant — without React, so it can be tested.
 * In an Anfrage they are uploaded at once; elsewhere they wait in the browser
 * until the person has chosen the Anfrage.
 */

export interface QueuedFile {
  key: string;
  /** Null: waits for an Anfrage. */
  submitId: string | null;
  name: string;
  state: "waiting" | "uploading" | "failed";
  /** Why it failed, for the person. */
  reason?: string;
}

export interface FileQueue {
  subscribe(listener: () => void): () => void;
  getSnapshot(): readonly QueuedFile[];
  add(submitId: string | null, files: readonly File[]): void;
  /** Those that wait go to this Anfrage. */
  assign(submitId: string): void;
  /** Those that wait for an Anfrage, to be used for something else. */
  waiting(): { key: string; file: File }[];
  /** Takes out one that waits or has failed. */
  drop(key: string): void;
  again(key: string): void;
  /** Uploaded here and not yet mentioned in a question. */
  arrivedIn(submitId: string): string[];
  /** Claude has got them. */
  told(ids: readonly string[]): void;
  isTold(id: string): boolean;
  /** A new conversation: Claude knows none of them. */
  forget(): void;
}

/** At the same time, so that a phone in the field gets through. */
const AT_ONCE = 3;

const FAILED = "Das hat nicht geklappt.";

export function createFileQueue({
  upload,
  onArrived,
}: {
  /** Answers the id of the stored file; throws a sentence for the person. */
  upload: (submitId: string, file: File) => Promise<string>;
  onArrived: () => void;
}): FileQueue {
  let entries: readonly QueuedFile[] = [];
  const contents = new Map<string, File>();
  const listeners = new Set<() => void>();
  let arrived: { id: string; submitId: string }[] = [];
  const known = new Set<string>();
  const active = new Set<string>();
  let number = 0;

  const set = (next: readonly QueuedFile[]) => {
    entries = next;
    listeners.forEach((listener) => listener());
  };
  const change = (key: string, patch: Partial<QueuedFile>) =>
    set(
      entries.map((entry) =>
        entry.key === key ? { ...entry, ...patch } : entry
      )
    );
  const remove = (key: string) => {
    contents.delete(key);
    set(entries.filter((entry) => entry.key !== key));
  };

  const next = () => {
    if (active.size >= AT_ONCE) return;
    const entry = entries.find(
      ({ key, state }) => state === "uploading" && !active.has(key)
    );
    const file = entry && contents.get(entry.key);
    if (!entry?.submitId || !file) return;
    const { key, submitId } = entry;
    active.add(key);
    void upload(submitId, file)
      .then(
        (id) => {
          arrived.push({ id, submitId });
          remove(key);
          onArrived();
        },
        (error: unknown) =>
          change(key, {
            state: "failed",
            reason: error instanceof UploadError ? error.message : FAILED,
          })
      )
      .then(() => {
        active.delete(key);
        next();
      });
    next();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => entries,

    add(submitId, files) {
      const added = files.map((file): QueuedFile => {
        number += 1;
        const key = `file-${number}`;
        contents.set(key, file);
        return {
          key,
          submitId,
          name: file.name,
          state: submitId ? "uploading" : "waiting",
        };
      });
      set([...entries, ...added]);
      next();
    },

    assign(submitId) {
      set(
        entries.map((entry) =>
          entry.state === "waiting"
            ? { ...entry, submitId, state: "uploading" }
            : entry
        )
      );
      next();
    },

    waiting: () =>
      entries.flatMap(({ key, state }) => {
        const file = contents.get(key);
        return state === "waiting" && file ? [{ key, file }] : [];
      }),

    drop(key) {
      if (!active.has(key)) remove(key);
    },

    again(key) {
      change(key, { state: "uploading", reason: undefined });
      next();
    },

    arrivedIn: (submitId) =>
      arrived
        .filter((entry) => entry.submitId === submitId)
        .map(({ id }) => id),
    told(ids) {
      ids.forEach((id) => known.add(id));
      arrived = arrived.filter(({ id }) => !known.has(id));
    },
    isTold: (id) => known.has(id),
    forget: () => known.clear(),
  };
}

/** Its message is written for the person. */
export class UploadError extends Error {}
