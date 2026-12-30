import mongoose from "mongoose";

export type ConflictCode =
  | "SLOT_TAKEN"
  | "HOLD_EXPIRED"
  | "TARGET_TEAM_BUSY"
  | "ALREADY_BOOKED"
  | "OUTSIDE_WINDOW"
  | "EQUIPMENT_TAKEN";

/** Raised on a scheduling conflict; API routes map this to HTTP 409. */
export class ConflictError extends Error {
  code: ConflictCode;
  /** A German sentence that names the conflict, if there is more to say. */
  detail?: string;
  constructor(code: ConflictCode, detail?: string) {
    super(code);
    this.name = "ConflictError";
    this.code = code;
    this.detail = detail;
  }
}

/** A write that lost against a unique index becomes this conflict. */
export async function orConflict<T>(
  code: ConflictCode,
  write: Promise<T>
): Promise<T> {
  try {
    return await write;
  } catch (error: any) {
    if (error?.code === 11000) throw new ConflictError(code);
    throw error;
  }
}

/** All or nothing. The database may run `fn` again after a write conflict. */
export async function withTransaction<T>(
  fn: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}
