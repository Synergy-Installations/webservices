import type { ClientSession, Model, Types } from "mongoose";

/** One step of deleting an Anfrage; the list is in submitDeletion.ts. */
export interface DeletionStep {
  /** Name of the model that is cleaned up. */
  model: string;
  /** Where it is, to look for what was left behind (storage/leftovers.ts). */
  source?: Model<any>;
  /**
   * Runs inside the transaction: use the session for every query, one after
   * the other, and send or delete nothing outside of the database here.
   */
  run(submitId: Types.ObjectId, session: ClientSession): Promise<void>;
}

/**
 * Thrown by a step if the Anfrage has to stay, with a sentence for the user.
 * The transaction ends and nothing is deleted.
 */
export class DeletionRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeletionRefused";
  }
}

/** Deletes every document that carries the id of the Anfrage. */
export const deleteBy = (
  model: Model<any>,
  field = "submitId"
): DeletionStep => ({
  model: model.modelName,
  source: model,
  run: async (submitId, session) => {
    await model.deleteMany({ [field]: submitId }, { session });
  },
});
