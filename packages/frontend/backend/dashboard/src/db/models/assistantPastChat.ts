import { Document, Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";
import { type StoredTalk, talkFields } from "./assistantChat";

/**
 * „Frühere Gespräche“: what somebody has put aside with „Neues Gespräch“. As
 * many as they like, also for the same Anfrage; that is why they do not lie
 * next to the running ones, of which there is only one per place. The `_id`
 * stays the same on the way here and back.
 */
export interface AssistantPastChatInterface
  extends StoredTalk,
    Document<Types.ObjectId> {
  tenantId: string;
  /**
   * The person has left the company since then. What is left is only what the
   * office may read, and nobody else sees it any more.
   */
  leftAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AssistantPastChatSchema = new Schema<AssistantPastChatInterface>(
  { ...talkFields(), leftAt: { type: Date, default: null } },
  { timestamps: true, versionKey: false }
);

AssistantPastChatSchema.index({ tenantId: 1, ownerId: 1, lastAt: -1 });
AssistantPastChatSchema.index({ submitId: 1 });
AssistantPastChatSchema.index({ tenantId: 1, keep: 1 });
AssistantPastChatSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<AssistantPastChatInterface>(
  "AssistantPastChat",
  "company",
  AssistantPastChatSchema,
  "assistantPastChats"
);
