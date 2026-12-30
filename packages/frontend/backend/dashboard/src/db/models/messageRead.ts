import { Document, Schema, Types } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/** Up to when a person has read a conversation or the messages of a step. */
export interface MessageReadInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  /** Mongo `User._id`. */
  dbUserId: Types.ObjectId;
  /** The conversation or step. */
  placeId: Types.ObjectId;
  /** Time of the newest message they have seen. */
  readAt: Date;
}

const MessageReadSchema = new Schema<MessageReadInterface>(
  {
    tenantId: tenantField,
    submitId: { type: Schema.Types.ObjectId, required: true, ref: "Submit" },
    dbUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    placeId: { type: Schema.Types.ObjectId, required: true },
    readAt: { type: Date, required: true },
  },
  { versionKey: false }
);

MessageReadSchema.index({ dbUserId: 1, placeId: 1 }, { unique: true });
MessageReadSchema.index({ submitId: 1 });

export default defineModel<MessageReadInterface>(
  "MessageRead",
  MessageReadSchema,
  "messagereads"
);
