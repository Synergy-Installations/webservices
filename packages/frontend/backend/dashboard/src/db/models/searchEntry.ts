import { Document, Schema, Types } from "mongoose";
import { INDEXED_KINDS, type IndexedKind } from "../../daily/search";
import { defineModel } from "../utils/defineModel";

/**
 * Words of a project and what is in it, for „Suche“ (daily/search.ts). Can
 * be thrown away at any time: it is built again from the real documents.
 * Goes with the Anfrage when it is deleted (daily/submitDeletion.ts).
 */
export interface SearchEntryInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  kind: IndexedKind;
  /** Step, conversation, file, offer, invoice; the project itself. */
  refId: Types.ObjectId;
  words: string[];
  around: string[];
  typoKeys: string[];
  at: Date;
}

const SearchEntrySchema = new Schema<SearchEntryInterface>({
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
  kind: { type: String, enum: INDEXED_KINDS, required: true },
  refId: { type: Schema.Types.ObjectId, required: true },
  words: { type: [String], required: true },
  around: { type: [String], default: [] },
  typoKeys: { type: [String], default: [] },
  at: { type: Date, required: true },
});

SearchEntrySchema.index({ submitId: 1, kind: 1, refId: 1 }, { unique: true });
SearchEntrySchema.index({ tenantId: 1, kind: 1, words: 1 });
SearchEntrySchema.index({ tenantId: 1, kind: 1, typoKeys: 1 });

export default defineModel<SearchEntryInterface>(
  "SearchEntry",
  "company",
  SearchEntrySchema
);
