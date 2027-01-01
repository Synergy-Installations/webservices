import { Document, Schema, Types } from "mongoose";
import { KEEP_RULES, type KeepRule } from "../../assistant/keeping";
import type { ProposalState } from "../../assistant/proposals";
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

/** What a running conversation and an earlier one have in common. */
export interface StoredTalk {
  tenantId: string;
  /** Mongo `User._id`. */
  ownerId: Types.ObjectId;
  /** Null for a conversation outside of an Anfrage. */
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
  /** The first question, or what the person called it. Null: nothing asked. */
  title: string | null;
  /** What both have said, for the search (platform/searchText.ts). */
  words: string[];
  /**
   * Places in `messages` of the questions that were asked while „Das Büro
   * kann dieses Gespräch lesen“ stood above them. Only these and their
   * answers may the office read (assistant/officeReads.ts).
   */
  noticed: number[];
  /** The last message; how long it is kept counts from here. */
  lastAt: Date | null;
  /** The rule `expiresAt` was worked out with (assistant/keepingStore.ts). */
  keep: KeepRule | null;
  /** Mongo deletes it then; null: never by itself. */
  expiresAt: Date | null;
}

/**
 * The conversation of one person with the assistant in the dashboard that is
 * going on: one per Anfrage, and one for everything else. Earlier ones are in
 * assistantPastChat.ts.
 */
export interface AssistantChatInterface
  extends StoredTalk, Document<Types.ObjectId> {
  tenantId: string;
  /** The answer that is being written; one at a time. */
  run: { id: string; until: Date; stop: boolean } | null;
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
      enum: [
        "open",
        "running",
        "done",
        "failed",
        "rejected",
        "practised",
        "old",
      ],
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

/** Makes them anew for each schema: Mongoose changes what it is given. */
export const talkFields = () => ({
  ownerId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  submitId: { type: Schema.Types.ObjectId, default: null, ref: "Submit" },
  messages: { type: [String], default: [] },
  proposals: { type: [StoredProposalSchema], default: [] },
  goneFiles: { type: [String], default: [] },
  toldUntil: { type: Date, default: () => new Date(0) },
  contextTokens: { type: Number, default: 0, min: 0 },
  title: { type: String, default: null },
  words: { type: [String], default: [] },
  noticed: { type: [Number], default: [] },
  lastAt: { type: Date, default: null },
  keep: { type: String, enum: [...KEEP_RULES, null], default: null },
  expiresAt: { type: Date, default: null },
});

const AssistantChatSchema = new Schema<AssistantChatInterface>(
  { ...talkFields(), run: { type: RunSchema, default: null } },
  { timestamps: true, versionKey: false }
);

AssistantChatSchema.index(
  { tenantId: 1, ownerId: 1, submitId: 1 },
  { unique: true }
);
AssistantChatSchema.index({ submitId: 1 });
// Which ones still follow an older rule.
AssistantChatSchema.index({ tenantId: 1, keep: 1 });
// Without a date in it Mongo leaves the document alone.
AssistantChatSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<AssistantChatInterface>(
  "AssistantChat",
  "company",
  AssistantChatSchema,
  "assistantChats"
);
