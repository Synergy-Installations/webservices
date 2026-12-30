import mongoose from "mongoose";

/**
 * All of `work` or nothing. Use the session for every query in it, one after
 * the other: a transaction does not run queries in parallel. It may run more
 * than once if somebody else writes the same documents.
 */
export async function inTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}
