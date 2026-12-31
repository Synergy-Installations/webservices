import { Schema, Types } from "mongoose";
import { NEWS_LIMITS } from "../../companies/helpRules";
import { defineModel } from "../utils/defineModel";

/**
 * „Was ist neu“: written by the operator, read by the people of every
 * company. Belongs to the operator (companies/newsStore.ts).
 */
export interface NewsItemInterface {
  _id: Types.ObjectId;
  tenantId: string;
  title: string;
  text: string;
  /** „YYYY-MM-DD“ */
  day: string;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const NewsItemSchema = new Schema<NewsItemInterface>(
  {
    title: { type: String, required: true, maxlength: NEWS_LIMITS.title },
    text: { type: String, required: true, maxlength: NEWS_LIMITS.text },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true }
);

NewsItemSchema.index({ tenantId: 1, day: -1 });

export default defineModel<NewsItemInterface>(
  "NewsItem",
  "company",
  NewsItemSchema,
  "newsitems"
);
