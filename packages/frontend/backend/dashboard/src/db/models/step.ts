import mongoose, { Document } from "mongoose";
import type { StepTask } from "../../orders/stepTasks";
import { defineModel } from "../utils/defineModel";
import { storedFileSchema } from "../utils/storedFileSchema";
import { MembersRights } from "../utils/types/members";

interface DefaultResponse {
  success: boolean;
}

export interface GetStepsInterface extends DefaultResponse {
  data: {
    steps: StepInterface[];
  };
}

export interface GetStepInterface extends DefaultResponse {
  data: {
    step: StepInterface;
  };
}

// interface MessagePopulatedUser extends Document<string> {
//   sentByUserId: {
//     firstName: string;
//     lastName: string;
//     emailAddress: string;
//   };
//   submitId: mongoose.Types.ObjectId;
//   message: string;
//   assets?: string[];
//   createdAt: Date;
// }

export interface AssetInterface {
  name: string;
  size: number;
  type: string;
  filePath: string;
  status: string;
  createdAt: Date;
}

export interface StepInterface extends Document<string> {
  order: number;
  title: string;
  description?: JSON;
  assets?: AssetInterface[];
  status: {
    message: string;
    code: string;
    color: string;
  };
  submitId: mongoose.Types.ObjectId;
  createdAt: Date;
  visibility: string;
  members?: MembersRights[];
  /**
   * Only for the office and the people of the step (`canSeeStepTasks`); the
   * routes take these fields out for everybody else (orders/stepTasks.ts).
   */
  tasks?: StepTask[];
  /** "YYYY-MM-DD" */
  dueDate?: string | null;
  assigneeId?: mongoose.Types.ObjectId | null;
  /** Set for steps from a Vorlage (`templateStepKey`). */
  templateKey?: string;
  /** „Leistungen“ it belongs to, by their key (services/definition.ts). */
  serviceKeys?: string[];
}

const StepTaskSchema = new mongoose.Schema<StepTask>(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, maxlength: 300 },
    order: { type: Number, required: true, default: 0 },
    needsPhoto: { type: Boolean, required: true, default: false },
    photos: { type: [storedFileSchema], required: true, default: [] },
    done: { type: Boolean, required: true, default: false },
    doneAt: { type: Date, required: false, default: null },
    doneBy: { type: String, required: false, default: null },
  },
  { _id: false, id: false }
);

const StepSchema = new mongoose.Schema<StepInterface>({
  order: { type: Number, required: true, default: 0 },
  title: { type: String, required: true, default: "Neuer Schritt" },
  description: {
    type: mongoose.Schema.Types.Mixed,
    required: false,
  },
  assets: { type: Array<AssetInterface>, required: false },
  status: {
    message: { type: String, required: false, default: "No status" },
    code: { type: String, required: false, default: "no_status" },
    color: { type: String, required: false, default: "CornflowerBlue" },
  },
  submitId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Submit",
  },
  createdAt: { type: Date, default: Date.now, required: true },
  visibility: { type: String, required: true, default: "private" },
  members: { type: Array<MembersRights>, required: false },
  tasks: { type: [StepTaskSchema], required: false, default: undefined },
  dueDate: {
    type: String,
    required: false,
    default: null,
    match: /^\d{4}-\d{2}-\d{2}$/,
  },
  assigneeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,
    default: null,
  },
  templateKey: { type: String, required: false },
  serviceKeys: { type: [String], required: false, default: undefined },
});

// Creating the steps of a Vorlage twice at the same moment makes them once.
StepSchema.index(
  { submitId: 1, templateKey: 1 },
  {
    unique: true,
    partialFilterExpression: { templateKey: { $type: "string" } },
  }
);
// „Meine Aufgaben“ and the reminders.
// The steps of a project; the unique one only has those of a template.
StepSchema.index({ submitId: 1, order: 1 });
StepSchema.index({ assigneeId: 1, dueDate: 1 });

export default defineModel<StepInterface>("Step", "company", StepSchema);
