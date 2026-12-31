import { Document, Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A company at the simulated payment service (billing/simulatedGateway.ts).
 * Only while developing and in tests; never written on the website.
 */
export interface SimulatedAccountInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Everything the service would know, as the gateway writes it. */
  data: unknown;
}

const SimulatedAccountSchema = new Schema<SimulatedAccountInterface>({
  data: { type: Schema.Types.Mixed, required: true },
});

SimulatedAccountSchema.index({ tenantId: 1 }, { unique: true });

export default defineModel<SimulatedAccountInterface>(
  "SimulatedAccount",
  "company",
  SimulatedAccountSchema
);
