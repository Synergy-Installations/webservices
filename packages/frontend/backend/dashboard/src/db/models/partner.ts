import { Document, Schema, Types } from "mongoose";
import { GOODS_GROUPS } from "../../material/groups";
import {
  PARTNER_KINDS,
  PARTNER_LIMITS,
  PartnerInput,
  RELIABILITY,
  REQUEST_CHANNELS,
} from "../../material/partner";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * A dealer, Subfirma or other partner. Checks and names are in
 * material/partner.ts. `note` and `reliability` are for the office only.
 */
export interface PartnerInterface
  extends PartnerInput, Document<Types.ObjectId> {
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

const text = (maxlength: number) => ({
  type: String,
  required: false,
  default: "",
  trim: true,
  maxlength,
});

const PartnerSchema = new Schema<PartnerInterface>(
  {
    tenantId: tenantField,
    kind: { type: String, enum: Object.keys(PARTNER_KINDS), required: true },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: PARTNER_LIMITS.name,
    },
    goodsGroups: {
      type: [{ type: String, enum: Object.keys(GOODS_GROUPS) }],
      required: true,
      default: [],
    },
    requestChannel: {
      type: String,
      enum: Object.keys(REQUEST_CHANNELS),
      required: true,
    },
    contactName: text(PARTNER_LIMITS.contactName),
    email: text(PARTNER_LIMITS.email),
    phone: text(PARTNER_LIMITS.phone),
    link: text(PARTNER_LIMITS.link),
    note: text(PARTNER_LIMITS.note),
    reliability: {
      type: String,
      enum: [...Object.keys(RELIABILITY), null],
      required: false,
      default: null,
    },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

PartnerSchema.index({ tenantId: 1, active: -1, name: 1 });
PartnerSchema.index({ tenantId: 1, goodsGroups: 1 });

export default defineModel<PartnerInterface>("Partner", PartnerSchema);
