import { Document, Schema, Types } from "mongoose";
import type { ProposalState } from "../../assistant/proposals";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/** A card of the assistant and what became of it. */
export interface StoredProposal {
  /** "v1", "v2" … */
  id: string;
  /** ProposalDraft as JSON: title, lines, call. */
  card: string;
  state: ProposalState;
  reason: string | null;
  changedAt: Date;
}

/**
 * The conversation of one person with the assistant in the dashboard: one per
 * Anfrage, and one for everything else. Only that person reads it. Mongo
 * deletes it 30 days after the last message.
 */
export interface AssistantChatInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Mongo `User._id`. */
  ownerId: Types.ObjectId;
  /** Null for the conversation outside of an Anfrage. */
  submitId: Types.ObjectId | null;
  /**
   * HistoryMessage as JSON, only ever added to. Text, because Claude has to
   * get back exactly what it wrote, down to empty objects.
   */
  messages: string[];
  proposals: StoredProposal[];
  /** Files Claude no longer gets to see, see assistant/files.ts. */
  goneFiles: string[];
  /** Claude knows what became of proposals until then. */
  toldUntil: Date;
  /** Size of the conversation in tokens. */
  contextTokens: number;
  /** The answer that is being written; one at a time. */
  run: { id: string; until: Date; stop: boolean } | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const StoredProposalSchema = new Schema<StoredProposal>(
  {
    id: { type: String, required: true },
    card: { type: String, required: true },
    state: {
      type: String,
      required: true,
      enum: ["open", "running", "done", "failed", "rejected"],
    },
    reason: { type: String, default: null },
    changedAt: { type: Date, required: true },
  },
  { _id: false, id: false }
);

const RunSchema = new Schema(
  {
    id: { type: String, required: true },
    until: { type: Date, required: true },
    stop: { type: Boolean, required: true, default: false },
  },
  { _id: false, id: false }
);

const AssistantChatSchema = new Schema<AssistantChatInterface>(
  {
    tenantId: tenantField,
    ownerId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    submitId: { type: Schema.Types.ObjectId, default: null, ref: "Submit" },
    messages: { type: [String], default: [] },
    proposals: { type: [StoredProposalSchema], default: [] },
    goneFiles: { type: [String], default: [] },
    toldUntil: { type: Date, default: () => new Date(0) },
    contextTokens: { type: Number, default: 0, min: 0 },
    run: { type: RunSchema, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false }
);

AssistantChatSchema.index(
  { tenantId: 1, ownerId: 1, submitId: 1 },
  { unique: true }
);
AssistantChatSchema.index({ submitId: 1 });
AssistantChatSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<AssistantChatInterface>(
  "AssistantChat",
  AssistantChatSchema,
  "assistantChats"
);
