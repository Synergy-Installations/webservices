import { Schema } from "mongoose";
import type { StoredFile } from "../../auth/submitInput";

/** An uploaded file inside another document (see `sanitizeStoredFile`). */
export const storedFileSchema = new Schema<StoredFile>(
  {
    name: { type: String, required: true, maxlength: 500 },
    filePath: { type: String, required: true, maxlength: 2000 },
    size: { type: Number, required: false },
    type: { type: String, required: false },
    status: { type: String, required: false },
    createdAt: { type: Date, required: false },
  },
  { _id: false }
);
