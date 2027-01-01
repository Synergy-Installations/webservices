import { Document, Schema, Types } from "mongoose";
import { OFFER_GROUPS, UNITS } from "../../material/groups";
import type { OfferLine } from "../../offers/lines";
import {
  OFFER_KINDS,
  OFFER_TEXT_KEYS,
  OfferAnswer,
  OfferContent,
} from "../../offers/offer";
import { OFFER_VARIANTS } from "../../offers/calculation";
import { CUSTOMER_TYPES } from "../../offers/calculationValues";
import type { PriceCheckResult } from "../../offers/priceCheck";
import type { Release } from "../../platform/release";
import { defineModel } from "../utils/defineModel";
import { provenanceSchema, releaseSchema } from "../utils/platformSchemas";

/**
 * One version of an offer (offers/offer.ts). The versions of an offer share
 * `seriesId` and the number. Goes with the Anfrage when it is deleted.
 *
 * Never send a document as it is to a customer: see offers/customerView.ts.
 */
export interface OfferInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  seriesId: Types.ObjectId;
  number: string | null;
  release: Release;
  content: OfferContent;
  priceCheck: PriceCheckResult | null;
  onHoldSince: Date | null;
  answer: OfferAnswer | null;
  pdf: { assetId: Types.ObjectId; filePath: string; name: string } | null;
  sentTo: string | null;
  /** A mail is on its way; keeps a second click from sending another. */
  sendingSince: Date | null;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const cents = { type: Number, required: false, default: null };
const text = { type: String, required: false, default: "" };

const LineSchema = new Schema<OfferLine>(
  {
    id: { type: String, required: true },
    group: { type: String, enum: Object.keys(OFFER_GROUPS), required: true },
    description: { type: String, required: true },
    type: text,
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, enum: Object.keys(UNITS), required: true },
    optional: { type: Boolean, required: true, default: false },
    unitCents: cents,
    articleId: { type: String, required: false, default: null },
    purchaseCents: cents,
    markupPercent: { type: Number, required: false, default: null },
    price: { type: provenanceSchema, required: false, default: null },
    fromClaude: { type: Boolean, required: true, default: false },
    service: { type: String, required: false },
  },
  // `id` is ours and means something else than Mongoose's virtual.
  { _id: false, id: false }
);

// Every price needs its source (platform/provenance.ts).
LineSchema.path("price").validate(function (this: OfferLine, value: unknown) {
  return value !== null || (!this.unitCents && !this.purchaseCents);
}, "A price needs a source");

const ContentSchema = new Schema<OfferContent>(
  {
    title: { type: String, required: true },
    kind: { type: String, enum: Object.keys(OFFER_KINDS), required: true },
    tolerancePercent: { type: Number, required: false, default: null },
    variant: {
      type: String,
      enum: Object.keys(OFFER_VARIANTS),
      required: true,
    },
    customerType: {
      type: String,
      enum: Object.keys(CUSTOMER_TYPES),
      required: true,
    },
    recipient: text,
    texts: Object.fromEntries(OFFER_TEXT_KEYS.map((key) => [key, text])),
    validUntil: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    tax: { type: Schema.Types.Mixed, required: true },
    lines: { type: [LineSchema], required: true, default: [] },
    internalNote: text,
    openQuestions: { type: [String], required: true, default: [] },
    calculation: { type: Schema.Types.Mixed, required: false, default: null },
    textsFromClaude: { type: Boolean, required: true, default: false },
    services: {
      type: [
        new Schema(
          {
            key: { type: String, required: true },
            name: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      required: false,
      // Missing is not the same as empty for an offer from before.
      default: undefined,
    },
  },
  { _id: false, minimize: false }
);

const AnswerSchema = new Schema<OfferAnswer>(
  {
    accepted: { type: Boolean, required: true },
    name: { type: String, required: true },
    reason: text,
    at: { type: Date, required: true },
    online: { type: Boolean, required: true },
    version: { type: Number, required: true },
    byUserId: { type: String, required: true },
  },
  { _id: false }
);

const PdfSchema = new Schema(
  {
    assetId: { type: Schema.Types.ObjectId, required: true },
    filePath: { type: String, required: true },
    name: { type: String, required: true },
  },
  { _id: false }
);

const OfferSchema = new Schema<OfferInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    seriesId: { type: Schema.Types.ObjectId, required: true },
    number: { type: String, required: false, default: null },
    release: { type: releaseSchema, required: true },
    content: { type: ContentSchema, required: true },
    priceCheck: { type: Schema.Types.Mixed, required: false, default: null },
    onHoldSince: { type: Date, required: false, default: null },
    answer: { type: AnswerSchema, required: false, default: null },
    pdf: { type: PdfSchema, required: false, default: null },
    sentTo: { type: String, required: false, default: null },
    sendingSince: { type: Date, required: false, default: null },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, minimize: false }
);

OfferSchema.index({ submitId: 1, createdAt: -1 });
OfferSchema.index({ tenantId: 1, updatedAt: -1 });
// Two people cannot start the same version, and no number is given twice.
OfferSchema.index({ seriesId: 1, "release.version": 1 }, { unique: true });
OfferSchema.index(
  { tenantId: 1, number: 1, "release.version": 1 },
  { unique: true, partialFilterExpression: { number: { $type: "string" } } }
);

export default defineModel<OfferInterface>("Offer", "company", OfferSchema);
