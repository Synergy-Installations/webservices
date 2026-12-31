import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/** Where the work goes on: an area, and the last record that is done. */
export interface ExportPosition {
  /** First the records of every area, then their files. */
  stage: "records" | "files";
  /** `DataArea.name`; "" at the start of a stage. */
  area: string;
  after: Types.ObjectId | string | null;
  /** So many files of the record after that are packed already. */
  files: number;
}

export interface ExportPart {
  id: string;
  /** „Daten 1.zip“ */
  name: string;
  kind: ExportPosition["stage"] | "single";
  /** Files or records in it. */
  count: number;
  size: number;
  filePath: string;
}

export const EXPORT_STATES = ["working", "ready", "failed", "expired"] as const;

/**
 * „Daten mitnehmen“: everything of a company, packed in the background in
 * several files (companies/dataExport.ts). They go by themselves after a few
 * days; the entry stays and says that there was one.
 */
export interface DataExportInterface {
  _id: Types.ObjectId;
  tenantId: string;
  state: (typeof EXPORT_STATES)[number];
  askedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  position: ExportPosition;
  parts: ExportPart[];
  /** Files that were not in the storage any more. */
  missing: string[];
  /** Records with files: looked at, and how many there are about. */
  looked: number;
  toLookAt: number;
  /** Somebody is at it until then. */
  busyUntil: Date | null;
  /** Tries of the piece that is next. */
  tries: number;
  doneAt: Date | null;
  expiresAt: Date | null;
}

const DataExportSchema = new Schema<DataExportInterface>(
  {
    state: { type: String, enum: EXPORT_STATES, default: "working" },
    askedBy: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    position: {
      type: new Schema<ExportPosition>(
        {
          stage: { type: String, enum: ["records", "files"], required: true },
          area: { type: String, default: "" },
          after: { type: Schema.Types.Mixed, default: null },
          files: { type: Number, default: 0 },
        },
        { _id: false }
      ),
      required: true,
    },
    parts: {
      type: [
        new Schema<ExportPart>(
          {
            id: { type: String, required: true },
            name: { type: String, required: true },
            kind: {
              type: String,
              enum: ["records", "files", "single"],
              required: true,
            },
            count: { type: Number, required: true },
            size: { type: Number, required: true },
            filePath: { type: String, required: true },
          },
          { _id: false, id: false }
        ),
      ],
      default: [],
    },
    missing: { type: [String], default: [] },
    looked: { type: Number, default: 0 },
    toLookAt: { type: Number, default: 0 },
    busyUntil: { type: Date, default: null },
    tries: { type: Number, default: 0 },
    doneAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One at a time.
DataExportSchema.index(
  { tenantId: 1, state: 1 },
  { unique: true, partialFilterExpression: { state: "working" } }
);
DataExportSchema.index({ tenantId: 1, createdAt: -1 });

export default defineModel<DataExportInterface>(
  "DataExport",
  "company",
  DataExportSchema
);
