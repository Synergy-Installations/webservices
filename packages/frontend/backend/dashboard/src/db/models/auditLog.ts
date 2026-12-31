import mongoose, { Document, Schema } from "mongoose";
import { companyFrame } from "../../platform/companyContext";
import { defineModel } from "../utils/defineModel";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  AUDIT_FIELDS,
  AuditAction,
  AuditEntityType,
  AuditField,
} from "../../auth/audit";

/**
 * Änderungsprotokoll: one entry per write that changed
 * an audited field (see `AUDITED_FIELDS` in auth/audit.ts).
 *
 * Append-only: the platform only ever inserts. There is no route that
 * changes or deletes entries, and the hooks below reject every update and
 * delete through this model. Someone with direct database access can still
 * change entries; protecting against that is out of scope for now.
 *
 * Retention: `expiresAt` is set when the entry is written
 * (AUDIT_LOG_RETENTION_DAYS, default: keep). MongoDB deletes entries whose
 * `expiresAt` has passed (TTL index); entries without one stay. The status
 * history of an Anfrage never gets one. See docs/aenderungsprotokoll.md.
 */
export interface AuditLogInterface extends Document<mongoose.Types.ObjectId> {
  actor: {
    /** Clerk user id. */
    userId: string;
    /** Mongo `User._id`. */
    dbUserId: mongoose.Types.ObjectId;
  };
  entityType: AuditEntityType;
  entityId: mongoose.Types.ObjectId;
  /** The Anfrage the entity belongs to; null for users. */
  submitId: mongoose.Types.ObjectId | null;
  action: AuditAction;
  /**
   * Name of the entity at the time of the entry, for entities that are gone
   * afterwards (the title of a deleted step); null otherwise.
   */
  label?: string | null;
  /** The person confirmed a card of the assistant instead of using the page. */
  via?: "assistant";
  changes: {
    field: AuditField;
    key?: string;
    before: unknown;
    after: unknown;
  }[];
  createdAt: Date;
  /** When MongoDB deletes the entry; null = never. */
  expiresAt: Date | null;
}

const AuditChangeSchema = new Schema(
  {
    field: { type: String, enum: AUDIT_FIELDS, required: true },
    key: { type: String, required: false },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const AuditLogSchema = new Schema<AuditLogInterface>(
  {
    actor: {
      userId: { type: String, required: true },
      dbUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    },
    entityType: { type: String, enum: AUDIT_ENTITY_TYPES, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    submitId: {
      type: Schema.Types.ObjectId,
      ref: "Submit",
      required: false,
      default: null,
    },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    label: { type: String, required: false, default: null },
    via: { type: String, enum: ["assistant"], required: false },
    changes: {
      type: [AuditChangeSchema],
      required: true,
      validate: {
        validator: (changes: unknown[]) => changes.length > 0,
        message: "An audit entry needs at least one change.",
      },
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    expiresAt: { type: Date, required: false, default: null },
  },
  { versionKey: false }
);

AuditLogSchema.index({ tenantId: 1, _id: -1 });
AuditLogSchema.index({ entityType: 1, entityId: 1, _id: -1 });
AuditLogSchema.index({ submitId: 1, _id: -1 });
// The evaluation: when a project went on to which step.
AuditLogSchema.index({
  tenantId: 1,
  entityType: 1,
  "changes.field": 1,
  createdAt: 1,
});
AuditLogSchema.index({ "actor.dbUserId": 1, _id: -1 });
// Retention: MongoDB removes an entry once `expiresAt` has passed. Entries
// whose `expiresAt` is null are never removed.
AuditLogSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

function appendOnly(): Error {
  return new Error(
    "AuditLog is append-only: entries cannot be changed or deleted."
  );
}

AuditLogSchema.pre(
  [
    "updateOne",
    "updateMany",
    "findOneAndUpdate",
    "findOneAndReplace",
    "replaceOne",
    "deleteOne",
    "findOneAndDelete",
  ],
  function (next) {
    next(appendOnly());
  }
);
/** All of them at once, together with a company that is closed for good. */
AuditLogSchema.pre("deleteMany", function (next) {
  const frame = companyFrame();
  next(
    frame && "companyId" in frame && frame.isBeingDeleted
      ? undefined
      : appendOnly()
  );
});
AuditLogSchema.pre(
  ["updateOne", "deleteOne"],
  { document: true, query: false },
  function (next) {
    next(appendOnly());
  }
);
AuditLogSchema.pre("save", function (next) {
  next(this.isNew ? undefined : appendOnly());
});

export default defineModel<AuditLogInterface>(
  "AuditLog",
  "company",
  AuditLogSchema
);
