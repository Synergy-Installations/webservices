import { Document, Schema, Types } from "mongoose";
import { OFFER_GROUPS, UNITS } from "../../material/groups";
import type {
  RequestAnswer,
  RequestLine,
  RequestText,
} from "../../material/materialRequest";
import { REQUEST_CHANNELS, RequestChannel } from "../../material/partner";
import type { Release } from "../../platform/release";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";
import { releaseSchema } from "../utils/platformSchemas";

/**
 * A question for prices to one dealer (material/materialRequest.ts). Name and
 * address of the dealer are kept as they were. Goes with the Anfrage when it
 * is deleted; prices from the answer stay with the articles.
 */
export interface MaterialRequestInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  partnerId: Types.ObjectId;
  partnerName: string;
  channel: RequestChannel;
  email: string;
  link: string;
  phone: string;
  lines: RequestLine[];
  text: RequestText;
  release: Release;
  answer: RequestAnswer | null;
  /** A mail is on its way; keeps a second click from sending another. */
  sendingSince: Date | null;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const text = { type: String, required: false, default: "" };

const LineSchema = new Schema<RequestLine>(
  {
    id: { type: String, required: true },
    articleId: { type: String, required: false, default: null },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, enum: Object.keys(UNITS), required: true },
    group: { type: String, enum: Object.keys(OFFER_GROUPS), required: true },
  },
  { _id: false, id: false }
);

const MaterialRequestSchema = new Schema<MaterialRequestInterface>(
  {
    tenantId: tenantField,
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", required: true },
    partnerName: { type: String, required: true },
    channel: {
      type: String,
      enum: Object.keys(REQUEST_CHANNELS),
      required: true,
    },
    email: text,
    link: text,
    phone: text,
    lines: { type: [LineSchema], required: true },
    text: {
      type: new Schema<RequestText>(
        {
          subject: { type: String, required: true },
          intro: text,
          outro: text,
          place: text,
        },
        { _id: false }
      ),
      required: true,
    },
    release: { type: releaseSchema, required: true },
    answer: {
      type: new Schema<RequestAnswer>(
        {
          asOf: { type: String, required: true },
          note: text,
          prices: { type: Schema.Types.Mixed, required: true },
        },
        { _id: false, minimize: false }
      ),
      required: false,
      default: null,
    },
    sendingSince: { type: Date, required: false, default: null },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

MaterialRequestSchema.index({ submitId: 1, createdAt: -1 });
MaterialRequestSchema.index({ tenantId: 1, partnerId: 1 });

export default defineModel<MaterialRequestInterface>(
  "MaterialRequest",
  MaterialRequestSchema
);
