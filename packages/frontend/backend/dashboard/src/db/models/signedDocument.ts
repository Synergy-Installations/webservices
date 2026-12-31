import { Schema, Types } from "mongoose";
import {
  SIGNATURE_LIMITS,
  SIGNATURE_SIDES,
  SIGNED_KINDS,
  type Signature,
  type SignedContent,
  type SignedKind,
  type SignedPart,
} from "../../documents/signatures";
import type { StoredFile } from "../../auth/submitInput";
import { defineModel } from "../utils/defineModel";
import { storedFileSchema } from "../utils/storedFileSchema";

/**
 * What somebody signed, in full, with the drawn names. It is written once;
 * only the PDF that is made of it is noted afterwards, also once. It goes
 * with the Anfrage and in no other way.
 */
export interface SignedDocumentInterface {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  kind: SignedKind;
  itemId: Types.ObjectId;
  content: SignedContent;
  hash: string;
  signatures: Signature[];
  place: string;
  signedAt: Date;
  /** Mongo `User._id` of whose login it was. */
  signedBy: string;
  pdf: StoredFile | null;
}

const required = { type: String, required: true } as const;

const PartSchema = new Schema<SignedPart>(
  {
    title: required,
    text: { type: String, default: "" },
    photos: {
      type: [
        new Schema({ name: required, filePath: required }, { _id: false }),
      ],
      required: true,
      default: [],
    },
  },
  { _id: false }
);

const SignedDocumentSchema = new Schema<SignedDocumentInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    kind: { type: String, enum: Object.keys(SIGNED_KINDS), required: true },
    itemId: { type: Schema.Types.ObjectId, required: true },
    content: {
      type: new Schema<SignedContent>(
        {
          title: required,
          facts: { type: [[String]], required: true, default: [] },
          parts: { type: [PartSchema], required: true, default: [] },
          statement: { type: String, default: "" },
        },
        { _id: false }
      ),
      required: true,
    },
    hash: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
    signatures: {
      type: [
        new Schema<Signature>(
          {
            side: {
              type: String,
              enum: Object.keys(SIGNATURE_SIDES),
              required: true,
            },
            name: { ...required, maxlength: SIGNATURE_LIMITS.name },
            strokes: { type: [[Number]], required: true },
          },
          { _id: false }
        ),
      ],
      required: true,
    },
    place: { ...required, maxlength: SIGNATURE_LIMITS.place },
    signedAt: { type: Date, required: true },
    signedBy: required,
    pdf: { type: storedFileSchema, required: false, default: null },
  },
  { versionKey: false }
);

SignedDocumentSchema.index({ submitId: 1, signedAt: -1 });
// Two clicks sign once.
SignedDocumentSchema.index({ tenantId: 1, itemId: 1 }, { unique: true });

const refuse = () =>
  new Error("A signed document cannot be changed, only its PDF is noted once.");

/** The one update there is: `{ $set: { pdf } }` where there is none yet. */
export const notesOnlyPdf = (update: unknown): boolean => {
  const { $set: set, ...others } = (update ?? {}) as {
    $set?: Record<string, unknown>;
  };
  return (
    !Object.keys(others).length && Object.keys(set ?? {}).join() === "pdf"
  );
};

SignedDocumentSchema.pre("updateOne", function (next) {
  next(
    notesOnlyPdf(this.getUpdate()) && this.getFilter().pdf === null
      ? undefined
      : refuse()
  );
});
SignedDocumentSchema.pre(
  ["updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne"],
  function (next) {
    next(refuse());
  }
);
SignedDocumentSchema.pre("save", function (next) {
  next(this.isNew ? undefined : refuse());
});

export default defineModel<SignedDocumentInterface>(
  "SignedDocument",
  "company",
  SignedDocumentSchema
);
