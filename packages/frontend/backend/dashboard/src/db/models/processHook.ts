import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * How a company and another program know each other in „Abläufe“: "in" is
 * the secret address of one process, "out" the key all its messages are
 * signed with. The secrets themselves are nowhere: they are worked out from
 * `nonce` and the secret of the server (processes/hookSecret.ts).
 */
export interface ProcessHookInterface {
  _id: Types.ObjectId;
  tenantId: string;
  kind: "in" | "out";
  /** "" with "out": one for the whole company. */
  processId: string;
  nonce: string;
  /** Hash of the address, to find it again; "" with "out". */
  addressHash: string;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

const ProcessHookSchema = new Schema<ProcessHookInterface>({
  kind: { type: String, enum: ["in", "out"], required: true },
  processId: { type: String, default: "" },
  nonce: { type: String, required: true },
  addressHash: { type: String, default: "" },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  createdAt: { type: Date, required: true },
  lastUsedAt: { type: Date, default: null },
});

ProcessHookSchema.index(
  { tenantId: 1, kind: 1, processId: 1 },
  { unique: true }
);
ProcessHookSchema.index({ addressHash: 1 });

export default defineModel<ProcessHookInterface>(
  "ProcessHook",
  "company",
  ProcessHookSchema,
  "processHooks"
);
