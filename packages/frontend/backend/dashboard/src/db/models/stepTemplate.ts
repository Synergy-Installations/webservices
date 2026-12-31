import { Document, Schema, Types } from "mongoose";
import {
  readStepCondition,
  TemplateStepDefinition,
  TemplateTaskDefinition,
} from "../../templates/templateDefinition";
import { StoredTemplate, TEMPLATE_LIMITS } from "../../templates/templateList";
import { defineModel } from "../utils/defineModel";

/**
 * A Vorlage changed or copied on /dashboard/vorlagen. The ones in the code
 * have no entry here until somebody changes them; deleting the entry brings
 * the one of the code back. Checks are in templates/templateList.ts.
 */
export interface StepTemplateInterface
  extends Omit<StoredTemplate, "steps">, Document<Types.ObjectId> {
  tenantId: string;
  steps: TemplateStepDefinition[];
  createdAt: Date;
  updatedAt: Date;
}

/** A key of TEMPLATE_CONDITIONS, or a question about an own field. */
const whenField = {
  type: Schema.Types.Mixed,
  validate: (value: unknown) =>
    value === null || readStepCondition(value) !== null,
  required: false,
  default: null,
};

const text = (maxlength: number) => ({
  type: String,
  required: false,
  default: "",
  trim: true,
  maxlength,
});

const TaskSchema = new Schema<TemplateTaskDefinition>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: TEMPLATE_LIMITS.title,
    },
    when: whenField,
    needsPhoto: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const StepSchema = new Schema<TemplateStepDefinition>(
  {
    key: { type: String, required: true },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: TEMPLATE_LIMITS.title,
    },
    when: whenField,
    tasks: { type: [TaskSchema], required: true, default: [] },
    phase: { type: Number, required: false, default: null },
    meaning: text(TEMPLATE_LIMITS.text),
    customer: text(TEMPLATE_LIMITS.text),
    informCustomer: { type: Boolean, required: true, default: false },
  },
  { _id: false }
);

const StepTemplateSchema = new Schema<StepTemplateInterface>(
  {
    key: { type: String, required: true },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: TEMPLATE_LIMITS.name,
    },
    description: text(TEMPLATE_LIMITS.description),
    steps: { type: [StepSchema], required: true },
    version: { type: Number, required: true, min: 1, default: 1 },
  },
  { timestamps: true }
);

StepTemplateSchema.index({ tenantId: 1, key: 1 }, { unique: true });

export default defineModel<StepTemplateInterface>(
  "StepTemplate",
  "company",
  StepTemplateSchema
);
