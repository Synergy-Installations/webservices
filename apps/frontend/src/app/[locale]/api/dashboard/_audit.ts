import type { Model } from "mongoose";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  AuditAction,
  AuditChange,
  AuditEntityType,
  auditExpiresAt,
  auditLabel,
  auditProjection,
  deletionChanges,
  diffAudited,
  parseAuditRetention,
} from "@com.synergy/frontend-backend-dashboard/audit";

/**
 * Änderungsprotokoll for the dashboard routes. What is
 * logged and how is decided in `@com.synergy/frontend-backend-dashboard/audit`
 * (unit-tested); this file only reads and writes the database.
 */

export interface AuditTarget {
  entityType: AuditEntityType;
  entityId: string;
  /** The Anfrage the entity belongs to (the Submit itself for "submit"). */
  submitId?: string | null;
}

type Actor = Pick<AccessContext, "userId" | "dbUserId">;

/**
 * Appends an entry with the audited fields this write changed; nothing if
 * none changed. Runs after the change is stored, so it never fails the
 * request: if the entry cannot be written, it goes to the server log
 * (Vercel) in full instead.
 */
export async function recordAudit(
  actor: Actor,
  target: AuditTarget,
  action: AuditAction,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>
): Promise<void> {
  const changes = diffAudited(target.entityType, before, after);
  if (!changes.length) return;
  await writeEntry(actor, target, action, changes, null);
}

/**
 * Appends the entry for a deleted step, chat or vault: its last visibility
 * and members (each to null) and its name, which cannot be looked up any
 * more afterwards. Never fails the request, like `recordAudit`.
 */
export async function recordDeletion(
  actor: Actor,
  target: AuditTarget,
  before: Record<string, unknown>,
  label: unknown
): Promise<void> {
  await writeEntry(
    actor,
    target,
    "delete",
    deletionChanges(target.entityType, before),
    auditLabel(label)
  );
}

async function writeEntry(
  actor: Actor,
  target: AuditTarget,
  action: AuditAction,
  changes: AuditChange[],
  label: string | null
): Promise<void> {
  if (!changes.length) return;
  const createdAt = new Date();
  const entry = {
    actor: { userId: actor.userId, dbUserId: actor.dbUserId },
    entityType: target.entityType,
    entityId: target.entityId,
    submitId: target.submitId ?? null,
    action,
    ...(label ? { label } : {}),
    changes,
    createdAt,
    expiresAt: auditExpiresAt(
      target.entityType,
      changes,
      parseAuditRetention(process.env.AUDIT_LOG_RETENTION_DAYS),
      createdAt
    ),
  };
  try {
    await AuditLog.create(entry);
  } catch (error) {
    console.error("AUDIT_LOG_WRITE_FAILED", JSON.stringify(entry), error);
  }
}

/**
 * `$set` on one document, with an entry in the change log. The update
 * returns the audited fields as they were right before this write (one
 * atomic step), so the entry shows exactly what this write replaced, even
 * if two people save at the same time. Returns false if no document
 * matches; read the document again for the response.
 */
export async function setWithAudit(
  model: Model<any>,
  filter: Record<string, unknown>,
  update: Record<string, unknown>,
  actor: Actor,
  target: AuditTarget,
  options: { runValidators?: boolean } = {}
): Promise<boolean> {
  if (!Object.keys(update).length) return !!(await model.exists(filter));
  const before = await model
    .findOneAndUpdate(
      filter,
      { $set: update },
      { new: false, runValidators: options.runValidators ?? true }
    )
    .select(auditProjection(target.entityType))
    .lean<Record<string, unknown>>();
  if (!before) return false;
  await recordAudit(actor, target, "update", before, update);
  return true;
}
