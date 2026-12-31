import { Document, Schema, Types } from "mongoose";
import type { StoredFile } from "../../auth/submitInput";
import {
  FREE_TASK_LIMITS,
  TASK_REPEATS,
  TASK_STATES,
  type TaskRepeat,
  type TaskState,
} from "../../daily/tasks";
import { defineModel } from "../utils/defineModel";
import { storedFileSchema } from "../utils/storedFileSchema";

/**
 * A task that stands for itself („Alle Aufgaben“); those of a step live in
 * the step. With a project it goes when that is deleted
 * (daily/submitDeletion.ts).
 */
export interface TaskInterface extends Document<Types.ObjectId> {
  tenantId: string;
  title: string;
  note: string;
  submitId: Types.ObjectId | null;
  assigneeId: Types.ObjectId | null;
  /** "YYYY-MM-DD" */
  dueDate: string | null;
  repeat: TaskRepeat | null;
  /** All repetitions of a task share it; null: it does not repeat. */
  seriesId: Types.ObjectId | null;
  /** The day of the month the series began with. */
  dayOfMonth: number | null;
  state: TaskState;
  photos: StoredFile[];
  /** Made by something else, e.g. a defect when the work was taken over. */
  source: { kind: "signature"; id: Types.ObjectId; item: string } | null;
  createdBy: Types.ObjectId;
  doneAt: Date | null;
  doneBy: Types.ObjectId | null;
  words: string[];
  typoKeys: string[];
  /** Counts up with every change. */
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const day = { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null };
const person = { type: Schema.Types.ObjectId, ref: "User", default: null };

const TaskSchema = new Schema<TaskInterface>(
  {
    title: { type: String, required: true, maxlength: FREE_TASK_LIMITS.title },
    note: { type: String, default: "", maxlength: FREE_TASK_LIMITS.note },
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
    assigneeId: person,
    dueDate: day,
    repeat: {
      type: String,
      enum: [...Object.keys(TASK_REPEATS), null],
      default: null,
    },
    seriesId: { type: Schema.Types.ObjectId, default: null },
    dayOfMonth: { type: Number, default: null, min: 1, max: 31 },
    state: {
      type: String,
      enum: Object.keys(TASK_STATES),
      required: true,
      default: "open",
    },
    photos: { type: [storedFileSchema], default: [] },
    source: {
      type: new Schema(
        {
          kind: { type: String, enum: ["signature"], required: true },
          id: { type: Schema.Types.ObjectId, required: true },
          item: { type: String, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    doneAt: { type: Date, default: null },
    doneBy: person,
    words: { type: [String], default: [] },
    typoKeys: { type: [String], default: [] },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true }
);

TaskSchema.index({ tenantId: 1, state: 1, assigneeId: 1, dueDate: 1 });
TaskSchema.index({ tenantId: 1, state: 1, dueDate: 1 });
TaskSchema.index({ tenantId: 1, doneAt: -1 });
TaskSchema.index({ submitId: 1 });
TaskSchema.index({ tenantId: 1, words: 1 });
TaskSchema.index({ tenantId: 1, typoKeys: 1 });
// Ticking a repeated task twice makes the next one once.
TaskSchema.index(
  { seriesId: 1, dueDate: 1 },
  {
    unique: true,
    partialFilterExpression: { seriesId: { $type: "objectId" } },
  }
);
// A defect becomes one task, however often it is tried.
TaskSchema.index(
  { tenantId: 1, "source.id": 1, "source.item": 1 },
  {
    unique: true,
    partialFilterExpression: { "source.id": { $type: "objectId" } },
  }
);

export default defineModel<TaskInterface>("Task", "company", TaskSchema);
