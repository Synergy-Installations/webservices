import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * How often a questionnaire was opened, begun and sent on one day. Only
 * counters: nothing in here belongs to a person.
 */
export interface QuestionnaireDayInterface {
  _id: Types.ObjectId;
  tenantId: string;
  questionnaireId: Types.ObjectId;
  /** "YYYY-MM-DD" */
  day: string;
  opened: number;
  started: number;
  submitted: number;
  /** By the key of the page. */
  shown: Record<string, number>;
  done: Record<string, number>;
  /** The office knows that the limit of this day is reached. */
  isFullNoted: boolean;
}

const QuestionnaireDaySchema = new Schema<QuestionnaireDayInterface>({
  questionnaireId: {
    type: Schema.Types.ObjectId,
    ref: "Questionnaire",
    required: true,
  },
  day: { type: String, required: true },
  opened: { type: Number, default: 0 },
  started: { type: Number, default: 0 },
  submitted: { type: Number, default: 0 },
  shown: { type: Schema.Types.Mixed },
  done: { type: Schema.Types.Mixed },
  isFullNoted: { type: Boolean, default: false },
});

QuestionnaireDaySchema.index(
  { tenantId: 1, questionnaireId: 1, day: 1 },
  { unique: true }
);

export default defineModel<QuestionnaireDayInterface>(
  "QuestionnaireDay",
  "company",
  QuestionnaireDaySchema
);
