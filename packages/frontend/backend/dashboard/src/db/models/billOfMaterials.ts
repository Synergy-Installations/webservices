import { Document, Schema, Types } from "mongoose";
import { MATERIAL_LIMITS, MaterialLine } from "../../material/billOfMaterials";
import { UNITS } from "../../material/groups";
import {
  MATERIAL_STATES,
  MATERIAL_TEXT_LIMITS,
  MaterialStatus,
} from "../../material/materialStatus";
import { defineModel } from "../utils/defineModel";
import { provenanceFields } from "../utils/platformSchemas";

/**
 * The material of one Anfrage (Stückliste): one document per Anfrage, with
 * quantities and without prices. Checks are in material/billOfMaterials.ts.
 * Goes with the Anfrage when it is deleted (material/submitDeletion.ts).
 */
export interface StoredMaterialLine
  extends Omit<MaterialLine, "articleId">, MaterialStatus {
  _id: Types.ObjectId;
  articleId: Types.ObjectId | null;
}

export interface BillOfMaterialsInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  lines: StoredMaterialLine[];
  createdAt: Date;
  updatedAt: Date;
}

// With an _id, so that a line can be found again to change it.
const LineSchema = new Schema<StoredMaterialLine>({
  articleId: { type: Schema.Types.ObjectId, ref: "Article", default: null },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: MATERIAL_LIMITS.name,
  },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, enum: Object.keys(UNITS), required: true },
  // Only in projects with „Leistungen“; nothing stands for all of them.
  service: { type: String, required: false, maxlength: 40 },
  state: {
    type: String,
    enum: Object.keys(MATERIAL_STATES),
    required: true,
    default: "open",
  },
  installed: { type: Number, required: false, default: null, min: 0 },
  dealer: {
    type: String,
    required: false,
    default: "",
    maxlength: MATERIAL_TEXT_LIMITS.dealer,
  },
  note: {
    type: String,
    required: false,
    default: "",
    maxlength: MATERIAL_TEXT_LIMITS.note,
  },
  ...provenanceFields,
});

const BillOfMaterialsSchema = new Schema<BillOfMaterialsInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    lines: { type: [LineSchema], required: true, default: [] },
  },
  { timestamps: true }
);

BillOfMaterialsSchema.index({ submitId: 1 }, { unique: true });

export default defineModel<BillOfMaterialsInterface>(
  "BillOfMaterials",
  "company",
  BillOfMaterialsSchema,
  "billsofmaterials"
);
