/**
 * Saves what is typed a moment after the last letter, one save after the
 * other. If one fails, nothing is lost: the next change or `flush` tries
 * again. No React, so it can be tested.
 */
export type SaveState =
  | { at: "saved" }
  /** Changed, will be saved in a moment. */
  | { at: "waiting" }
  | { at: "saving" }
  | {
      at: "failed";
      message: string;
      /** Somebody else saved: this version can never be saved any more. */
      isOver: boolean;
    };

/** Null: it worked. */
export type SaveProblem = { message: string; isOver: boolean } | null;

export interface Autosave<T> {
  change: (value: T) => void;
  /** Saves now what is still open. False if it did not work. */
  flush: () => Promise<boolean>;
}

export function createAutosave<T>(
  save: (value: T) => Promise<SaveProblem>,
  onState: (state: SaveState) => void,
  wait = 1200
): Autosave<T> {
  let open: { value: T } | null = null;
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isOver = false;

  const run = async (): Promise<boolean> => {
    while (open) {
      const { value } = open;
      open = null;
      onState({ at: "saving" });
      const problem = await save(value);
      if (problem) {
        // Unless something newer was typed meanwhile.
        open ??= { value };
        isOver = problem.isOver;
        onState({ at: "failed", ...problem });
        return false;
      }
      onState({ at: "saved" });
    }
    return true;
  };

  const flush = (): Promise<boolean> => {
    clearTimeout(timer);
    if (isOver) return Promise.resolve(false);
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    flush,
    change: (value) => {
      open = { value };
      if (isOver) return;
      clearTimeout(timer);
      timer = setTimeout(flush, wait);
      if (!running) onState({ at: "waiting" });
    },
  };
}
