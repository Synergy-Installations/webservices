import { Document, Schema, Types } from "mongoose";
import type { AddedData, ContactData } from "../../daily/contacts";
import { defineModel } from "../utils/defineModel";

/** Another contact that went up in this one; what it brought can go back. */
export interface ContactMerge {
  contactId: Types.ObjectId;
  name: string;
  added: AddedData;
  /** Its Anfragen, which belong to this one now. */
  submitIds: Types.ObjectId[];
  /** Who and when. */
  by: string;
  at: Date;
}

/**
 * „Kontakte“ (daily/contacts.ts). An Anfrage names its contact in
 * `Submit.contactId`.
 */
export interface ContactInterface
  extends Document<Types.ObjectId>, ContactData {
  tenantId: string;
  /** Of `contactKeys`: what the list sorts and finds by. */
  name: string;
  sortKey: string;
  phoneKeys: string[];
  words: string[];
  typoKeys: string[];
  /** Contacts somebody said are not the same. */
  apartFrom: Types.ObjectId[];
  merges: ContactMerge[];
  /** Went up in this one; stays to be taken back. */
  mergedInto: Types.ObjectId | null;
  /**
   * Its data is gone, the document stays: otherwise the Anfragen that have to
   * be kept would make a new contact.
   */
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const text = { type: String, required: false, default: "" };
const texts = { type: [String], required: true, default: [] };

const AddressSchema = new Schema({ label: text, text }, { _id: false });
const PersonSchema = new Schema(
  { name: text, role: text, email: text, phone: text },
  { _id: false }
);
const MergeSchema = new Schema<ContactMerge>(
  {
    contactId: { type: Schema.Types.ObjectId, required: true },
    name: text,
    added: { type: Schema.Types.Mixed, required: true },
    submitIds: { type: [Schema.Types.ObjectId], required: true, default: [] },
    by: text,
    at: { type: Date, required: true },
  },
  { _id: false, minimize: false }
);

const ContactSchema = new Schema<ContactInterface>(
  {
    kind: { type: String, enum: ["person", "company"], required: true },
    firstName: text,
    lastName: text,
    companyName: text,
    emails: texts,
    phones: texts,
    addresses: { type: [AddressSchema], required: true, default: [] },
    people: { type: [PersonSchema], required: true, default: [] },
    note: text,
    tags: texts,
    name: text,
    sortKey: text,
    phoneKeys: texts,
    words: texts,
    typoKeys: texts,
    apartFrom: {
      type: [Schema.Types.ObjectId],
      required: true,
      default: [],
    },
    merges: { type: [MergeSchema], required: true, default: [] },
    mergedInto: { type: Schema.Types.ObjectId, required: false, default: null },
    deletedAt: { type: Date, required: false, default: null },
  },
  { timestamps: true }
);

// Two Anfragen at the same moment make one contact. What went up in another
// contact keeps its address for the way back.
ContactSchema.index(
  { tenantId: 1, emails: 1 },
  {
    unique: true,
    partialFilterExpression: { emails: { $type: "string" }, mergedInto: null },
  }
);
ContactSchema.index({ tenantId: 1, "people.email": 1 });
ContactSchema.index({ tenantId: 1, mergedInto: 1, sortKey: 1 });
ContactSchema.index({ tenantId: 1, words: 1 });
ContactSchema.index({ tenantId: 1, typoKeys: 1 });
ContactSchema.index({ tenantId: 1, tags: 1 });

export default defineModel<ContactInterface>(
  "Contact",
  "company",
  ContactSchema
);
