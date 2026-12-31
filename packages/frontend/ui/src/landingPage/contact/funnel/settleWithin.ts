/**
 * The answer of `promise`, or a rejection after `ms`, so that nobody waits
 * forever for a service that does not answer. While `isBusy` says that the
 * visitor is doing something (e.g. solving a challenge), it keeps waiting.
 */
export function settleWithin<T>(
  promise: Promise<T>,
  ms: number,
  isBusy: () => boolean = () => false
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    const check = () => {
      timer = setTimeout(
        () => (isBusy() ? check() : reject(new Error("No answer in time"))),
        ms
      );
    };
    check();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
