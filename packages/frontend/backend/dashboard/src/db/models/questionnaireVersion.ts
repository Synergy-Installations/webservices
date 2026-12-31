import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A published version of a questionnaire. Never changed and never deleted:
 * visitors stay on the one they began with, and every Anfrage names the one
 * it was made with.
 */
export interface QuestionnaireVersionInterface {
  _id: Types.ObjectId;
  tenantId: string;
  questionnaireId: Types.ObjectId;
  version: number;
  /** See forms/definition.ts. */
  definition: unknown;
  publishedAt: Date;
  publishedBy: string;
}

const QuestionnaireVersionSchema = new Schema<QuestionnaireVersionInterface>(
  {
    questionnaireId: {
      type: Schema.Types.ObjectId,
      ref: "Questionnaire",
      required: true,
    },
    version: { type: Number, required: true },
    definition: { type: Schema.Types.Mixed, required: true },
    publishedAt: { type: Date, required: true },
    publishedBy: { type: String, default: "" },
  },
  { minimize: false }
);

QuestionnaireVersionSchema.index(
  { tenantId: 1, questionnaireId: 1, version: 1 },
  { unique: true }
);

export default defineModel<QuestionnaireVersionInterface>(
  "QuestionnaireVersion",
  "company",
  QuestionnaireVersionSchema
);
