/** A service took longer than somebody should have to wait for it. */
export class TimeLimitError extends Error {
  constructor() {
    super("TIME_LIMIT");
    this.name = "TimeLimitError";
  }
}

/** Runs work, or gives up on it (`TimeLimitError`). */
export type RunWithin = <T>(work: () => Promise<T>) => Promise<T>;

/** No limit. */
export const withoutLimit: RunWithin = (work) => work();

/**
 * One time budget for all calls to a service in a request: whoever fills in a
 * form waits `ms` for it at most, however many calls there are. After that
 * the work is not started any more. Work that has begun is not stopped, only
 * no longer waited for.
 */
export function timeLimit(ms: number): RunWithin {
  const end = Date.now() + ms;
  return async (work) => {
    const left = end - Date.now();
    if (left <= 0) throw new TimeLimitError();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const running = work();
    // Fails after nobody waits any more: not an unhandled error.
    running.catch(() => {});
    try {
      return await Promise.race([
        running,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new TimeLimitError()), left);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}
