import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * An own questionnaire of a company: the draft somebody works on, and which
 * version is online. Read and written through forms/formStore.ts.
 */
export interface QuestionnaireInterface {
  _id: Types.ObjectId;
  tenantId: string;
  name: string;
  /** Last part of its address, /f/<company>/<slug>. */
  slug: string;
  /** See forms/definition.ts. */
  draft: unknown;
  /** Counts every save, so that two people do not overwrite each other. */
  draftVersion: number;
  /** The draft as it was when it was published last. */
  publishedDraft: number | null;
  /** Number of the version that is online; null: none yet. */
  publishedVersion: number | null;
  publishedAt: Date | null;
  /** On which websites of the company it may stand. */
  websites: string[];
  /** Not online any more; its Anfragen stay as they are. */
  isRetired: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const QuestionnaireSchema = new Schema<QuestionnaireInterface>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    draft: { type: Schema.Types.Mixed, required: true },
    draftVersion: { type: Number, required: true, default: 1 },
    publishedDraft: { type: Number, default: null },
    publishedVersion: { type: Number, default: null },
    publishedAt: { type: Date, default: null },
    websites: { type: [String], default: [] },
    isRetired: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { minimize: false }
);

QuestionnaireSchema.index({ tenantId: 1, slug: 1 }, { unique: true });

export default defineModel<QuestionnaireInterface>(
  "Questionnaire",
  "company",
  QuestionnaireSchema
);
