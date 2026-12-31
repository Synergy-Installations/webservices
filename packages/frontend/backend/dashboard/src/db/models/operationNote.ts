import { Schema } from "mongoose";
import { OPERATION_KINDS, type OperationKind } from "../../operations/names";
import { defineModel } from "../utils/defineModel";

/**
 * „Betrieb“, for the operator: how often something failed or took long, one
 * document per day, company and name. Names of routes and models only, no
 * ids, no texts. Goes by itself after 30 days.
 */
export interface OperationNoteInterface {
  /** `day|companyId|kind|name` */
  _id: string;
  day: string;
  companyId: string;
  kind: OperationKind;
  name: string;
  count: number;
  /** The longest of that day. */
  ms: number;
  lastAt: Date;
}

const OperationNoteSchema = new Schema<OperationNoteInterface>(
  {
    _id: { type: String, required: true },
    day: { type: String, required: true },
    companyId: { type: String, required: true },
    kind: { type: String, enum: OPERATION_KINDS, required: true },
    name: { type: String, required: true, maxlength: 200 },
    count: { type: Number, required: true, default: 0 },
    ms: { type: Number, required: true, default: 0 },
    lastAt: { type: Date, required: true },
  },
  { versionKey: false }
);

OperationNoteSchema.index(
  { lastAt: 1 },
  { expireAfterSeconds: 30 * 24 * 60 * 60 }
);
OperationNoteSchema.index({ day: 1, kind: 1 });

export default defineModel<OperationNoteInterface>(
  "OperationNote",
  "everyone",
  OperationNoteSchema
);
