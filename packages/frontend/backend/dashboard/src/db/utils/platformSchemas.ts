import { Schema } from "mongoose";
import { isCents } from "../../platform/money";
import { hasProvenance, Provenance } from "../../platform/provenance";
import { RELEASE_STATES } from "../../platform/release";

/** Parts of schemas that several collections share. */

/** Whole cents. */
export const centsField = {
  type: Number,
  required: true,
  validate: { validator: isCents, message: "Must be whole cents" },
} as const;

/**
 * Source, assumption and date of a number (platform/provenance.ts). Nothing
 * is stored without them.
 */
export const provenanceFields = {
  source: { type: String, required: true, trim: true, minlength: 1 },
  assumed: { type: Boolean, required: true },
  asOf: {
    type: String,
    required: true,
    match: /^\d{4}-\d{2}-\d{2}$/,
  },
} as const;

export const provenanceSchema = new Schema<Provenance>(provenanceFields, {
  _id: false,
});

/** Use as `validate` where the parts are stored in a free form. */
export const provenanceValidator = {
  validator: hasProvenance,
  message: "Needs a source, assumed and asOf",
};

const authorSchema = new Schema(
  {
    kind: { type: String, enum: ["person", "service"], required: true },
    /** Mongo id of the user, for a person. */
    userId: { type: String, required: false },
    /** For a service, e.g. "Claude". */
    name: { type: String, required: false },
  },
  { _id: false }
);

const releaseStepSchema = new Schema(
  {
    by: { type: authorSchema, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

/** State of something that has to be released (platform/release.ts). */
export const releaseSchema = new Schema(
  {
    state: {
      type: String,
      enum: RELEASE_STATES,
      required: true,
      default: "draft",
    },
    version: { type: Number, required: true, min: 1, default: 1 },
    writtenBy: { type: [authorSchema], required: true },
    released: { type: releaseStepSchema, required: false, default: null },
    sent: { type: releaseStepSchema, required: false, default: null },
    withdrawn: { type: releaseStepSchema, required: false, default: null },
  },
  { _id: false }
);
