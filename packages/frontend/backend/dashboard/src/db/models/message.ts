import mongoose, { Document } from "mongoose";
// import User from "@com.synergy/frontend-backend-dashboard/user";
import Submit from "./submit";
import { AssetInterface } from "./step";
import { defineModel } from "../utils/defineModel";
import "./user"; // registers "User" for populate()

export interface GetMessagesInterface {
  success: boolean;
  data: {
    submit: {
      emailAddress: string;
    };
    messages: MessagePopulatedUser[];
  };
}

export interface MessagePopulatedUser extends Document<string> {
  sentByUserId: {
    _id: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
  };
  submitId: mongoose.Types.ObjectId;
  /** "" for a message that is files only, or was taken back. */
  message: string;
  assets?: AssetInterface[];
  createdAt: Date;
  /** Set when it was taken back; text and files are gone then. */
  deletedAt?: Date | null;
}

export interface MessageInterface extends Document<string> {
  sentByUserId: mongoose.Types.ObjectId;
  submitId: mongoose.Types.ObjectId;
  message: string;
  assets?: AssetInterface[];
  createdAt: Date;
  stepId?: mongoose.Types.ObjectId;
  chatId: mongoose.Types.ObjectId;
  /** Given by the browser: the same message sent twice is stored once. */
  clientId?: string;
  deletedAt?: Date | null;
  deletedByUserId?: mongoose.Types.ObjectId | null;
}

const MessageSchema = new mongoose.Schema<MessageInterface>({
  sentByUserId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "User",
  },
  submitId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Submit",
  },
  message: { type: String, default: "" },
  assets: { type: Array<AssetInterface>, required: false },
  createdAt: { type: Date, default: Date.now, required: true },
  stepId: {
    type: mongoose.Schema.Types.ObjectId,
    required: false,
    ref: "Step",
  },
  chatId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Chat",
  },
  clientId: { type: String, required: false },
  deletedAt: { type: Date, required: false },
  deletedByUserId: {
    type: mongoose.Schema.Types.ObjectId,
    required: false,
    ref: "User",
  },
});

MessageSchema.index(
  { sentByUserId: 1, clientId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientId: { $type: "string" } },
  }
);
// For the unread messages of the last weeks.
MessageSchema.index({ createdAt: 1 });
MessageSchema.index({ submitId: 1, createdAt: -1 });
// What was said in one place.
MessageSchema.index({ chatId: 1, createdAt: 1 });
MessageSchema.index({ stepId: 1, createdAt: 1 });

export default defineModel<MessageInterface>(
  "Message",
  "company",
  MessageSchema
);
