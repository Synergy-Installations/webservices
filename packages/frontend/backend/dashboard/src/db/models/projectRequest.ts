import { Document, Schema, Types } from "mongoose";
import {
  REQUEST_KINDS,
  REQUEST_LIMITS,
  REQUEST_ORIGINS,
  REQUEST_STATES,
  REQUEST_STEPS,
  REQUEST_TO,
  type RequestAnswer,
  type RequestEntry,
  type StoredRequest,
} from "../../requests/request";
import { defineModel } from "../utils/defineModel";

/**
 * Something that is still needed for a project, with the answer and how it
 * came about. Rules are in requests/request.ts, everything that changes one
 * is in requests/requestStore.ts. Goes with the Anfrage when it is deleted
 * (requests/submitDeletion.ts).
 */
export interface ProjectRequestInterface
  extends
    Omit<
      StoredRequest,
      | "_id"
      | "submitId"
      | "toUserId"
      | "vaultId"
      | "createdByUserId"
      | "drafts"
      | "answer"
      | "history"
    >,
    Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  toUserId: Types.ObjectId | null;
  vaultId: Types.ObjectId | null;
  createdByUserId: Types.ObjectId | null;
  drafts: StoredRequest["drafts"];
  answer: RequestAnswer | null;
  history: RequestEntry[];
  updatedAt: Date;
}

const day = { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null };
const user = { type: Schema.Types.ObjectId, ref: "User", default: null };
const keys = (object: object) => Object.keys(object);

const fileFields = {
  name: { type: String, required: true, maxlength: 500 },
  filePath: { type: String, required: true, maxlength: 2000 },
  size: { type: Number },
  type: { type: String },
  createdAt: { type: Date },
  /** What a look at the photo said. Only a hint. */
  hint: {
    type: new Schema(
      {
        isFine: { type: Boolean, required: true },
        text: { type: String, default: "", maxlength: 300 },
      },
      { _id: false }
    ),
    default: null,
  },
};

const ProjectRequestSchema = new Schema<ProjectRequestInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    kind: { type: String, enum: keys(REQUEST_KINDS), required: true },
    title: { type: String, required: true, maxlength: REQUEST_LIMITS.title },
    hint: { type: String, default: "", maxlength: REQUEST_LIMITS.hint },
    picture: { type: String, default: "" },
    options: { type: [String], default: [] },
    unit: { type: String, default: "" },
    days: { type: [String], default: [] },
    reserves: { type: Boolean, default: false },
    dueDate: day,
    isRequired: { type: Boolean, default: true },
    to: { type: String, enum: keys(REQUEST_TO), required: true },
    toUserId: user,
    vaultId: { type: Schema.Types.ObjectId, ref: "Vault", default: null },
    origin: { type: String, enum: keys(REQUEST_ORIGINS), required: true },
    originKey: { type: String, default: "" },
    clientId: { type: String, default: "" },
    state: {
      type: String,
      enum: keys(REQUEST_STATES),
      required: true,
      default: "open",
    },
    reason: { type: String, default: "", maxlength: REQUEST_LIMITS.reason },
    answer: {
      type: new Schema(
        {
          text: { type: String, default: "", maxlength: REQUEST_LIMITS.text },
          files: {
            type: [new Schema(fileFields, { _id: false })],
            default: [],
          },
          at: { type: Date, required: true },
          byUserId: { type: String, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    drafts: {
      type: [
        new Schema(
          { ...fileFields, byUserId: { type: String, required: true } },
          { _id: false }
        ),
      ],
      default: [],
    },
    history: {
      type: [
        new Schema(
          {
            what: { type: String, enum: keys(REQUEST_STEPS), required: true },
            at: { type: Date, required: true },
            byUserId: { type: String, default: null },
            text: { type: String, default: "" },
            files: { type: Number, default: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    createdByUserId: user,
    askedOn: { ...day, required: true },
    reminders: { type: Number, default: 0 },
    remindedOn: day,
    gaveUpOn: day,
    overdueFor: day,
    revision: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ProjectRequestSchema.index({ submitId: 1, createdAt: 1 });
ProjectRequestSchema.index({ tenantId: 1, state: 1, dueDate: 1 });
// Sent twice, e.g. after a lost answer, it is asked for once.
ProjectRequestSchema.index(
  { submitId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $gt: "" } } }
);

export default defineModel<ProjectRequestInterface>(
  "ProjectRequest",
  "company",
  ProjectRequestSchema,
  "projectRequests"
);
