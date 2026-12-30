import { Document, Schema, Types } from "mongoose";
import {
  ARTICLE_LIMITS,
  ArticleInput,
  ArticlePrices,
  PurchasePrice,
} from "../../material/article";
import {
  GOODS_GROUPS,
  OFFER_GROUPS,
  ROOF_TYPES,
  UNITS,
} from "../../material/groups";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";
import { centsField, provenanceFields } from "../utils/platformSchemas";

/**
 * An article with its purchase price. Checks are in material/article.ts.
 * Change a price only through `withPrice`, so that the old one is kept.
 * Prices are for the office only.
 */
export interface ArticleInterface
  extends
    Omit<ArticleInput, "partnerId">,
    ArticlePrices,
    Document<Types.ObjectId> {
  tenantId: string;
  partnerId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const PriceSchema = new Schema<PurchasePrice>(
  { cents: centsField, ...provenanceFields },
  { _id: false }
);

const ArticleSchema = new Schema<ArticleInterface>(
  {
    tenantId: tenantField,
    number: {
      type: String,
      required: false,
      default: "",
      trim: true,
      maxlength: ARTICLE_LIMITS.number,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: ARTICLE_LIMITS.name,
    },
    group: { type: String, enum: Object.keys(OFFER_GROUPS), required: true },
    goodsGroup: {
      type: String,
      enum: Object.keys(GOODS_GROUPS),
      required: true,
    },
    unit: { type: String, enum: Object.keys(UNITS), required: true },
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", default: null },
    roofTypes: {
      type: [{ type: String, enum: Object.keys(ROOF_TYPES) }],
      required: true,
      default: [],
    },
    price: { type: PriceSchema, required: false, default: null },
    earlierPrices: { type: [PriceSchema], required: true, default: [] },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

// The same number twice at one dealer would make reading in prices guess.
ArticleSchema.index(
  { tenantId: 1, partnerId: 1, number: 1 },
  { unique: true, partialFilterExpression: { number: { $gt: "" } } }
);
ArticleSchema.index({ tenantId: 1, active: -1, group: 1, name: 1 });

export default defineModel<ArticleInterface>("Article", ArticleSchema);
