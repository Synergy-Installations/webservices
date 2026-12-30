import type { ClientSession, Model, Types } from "mongoose";

/** One step of deleting an Anfrage; the list is in submitDeletion.ts. */
export interface DeletionStep {
  /** Name of the model that is cleaned up. */
  model: string;
  /**
   * Runs inside the transaction: use the session for every query, one after
   * the other, and send or delete nothing outside of the database here.
   */
  run(submitId: Types.ObjectId, session: ClientSession): Promise<void>;
}

/** Deletes every document that carries the id of the Anfrage. */
export const deleteBy = (
  model: Model<any>,
  field = "submitId"
): DeletionStep => ({
  model: model.modelName,
  run: async (submitId, session) => {
    await model.deleteMany({ [field]: submitId }, { session });
  },
});
