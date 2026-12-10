import { describe, it, expect, beforeAll } from "vitest";
import mongoose from "mongoose";
import AuditLog from "../auditLog";

/**
 * Append-only checks without a database: the hooks must reject every update
 * and delete before anything is sent. With `bufferCommands` off, a call that
 * got past the hooks fails at once with a connection error instead, so the
 * tests can tell the two apart.
 */

const ID = "64b7f0c2a1b2c3d4e5f60718";

const validEntry = () => ({
  actor: { userId: "user_123", dbUserId: ID },
  entityType: "submit",
  entityId: ID,
  submitId: ID,
  action: "update",
  changes: [{ field: "status", before: null, after: { code: "new" } }],
});

const APPEND_ONLY = /append-only/;

beforeAll(() => {
  mongoose.set("bufferCommands", false);
});

describe("AuditLog model", () => {
  it("accepts a complete entry", () => {
    const entry = new AuditLog(validEntry());
    expect(entry.validateSync()).toBeUndefined();
    expect(entry.createdAt).toBeInstanceOf(Date);
    expect(entry.expiresAt).toBeNull();
  });

  it("accepts the deletion of a step with the title it keeps", () => {
    const entry = new AuditLog({
      ...validEntry(),
      entityType: "step",
      action: "delete",
      label: "Montage",
      changes: [{ field: "visibility", before: "private", after: null }],
    });
    expect(entry.validateSync()).toBeUndefined();
    expect(entry.label).toBe("Montage");
    expect(new AuditLog(validEntry()).label).toBeNull();
  });

  it("rejects entries without changes, with unknown types, fields or actions", () => {
    const invalid = [
      { ...validEntry(), changes: [] },
      { ...validEntry(), entityType: "booking" },
      { ...validEntry(), action: "remove" },
      { ...validEntry(), changes: [{ field: "title", before: "a", after: "b" }] },
      { ...validEntry(), actor: { userId: "user_123" } },
    ];
    for (const entry of invalid) {
      expect(new AuditLog(entry).validateSync()).toBeDefined();
    }
  });

  it("rejects every update and delete through the model", async () => {
    const attempts = [
      () => AuditLog.updateOne({ _id: ID }, { $set: { action: "create" } }),
      () => AuditLog.updateMany({}, { $set: { action: "create" } }),
      () => AuditLog.findOneAndUpdate({ _id: ID }, { $set: { action: "create" } }),
      () => AuditLog.findByIdAndUpdate(ID, { $set: { action: "create" } }),
      () => AuditLog.findOneAndReplace({ _id: ID }, validEntry()),
      () => AuditLog.replaceOne({ _id: ID }, validEntry()),
      () => AuditLog.deleteOne({ _id: ID }),
      () => AuditLog.deleteMany({}),
      () => AuditLog.findOneAndDelete({ _id: ID }),
      () => AuditLog.findByIdAndDelete(ID),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toThrow(APPEND_ONLY);
    }
  });

  it("rejects saving, updating or deleting a stored entry", async () => {
    const stored = AuditLog.hydrate({
      _id: ID,
      ...validEntry(),
      createdAt: new Date(),
      expiresAt: null,
    });
    stored.set("action", "create");
    await expect(stored.save()).rejects.toThrow(APPEND_ONLY);
    await expect(stored.deleteOne()).rejects.toThrow(APPEND_ONLY);
    await expect(
      stored.updateOne({ $set: { action: "create" } })
    ).rejects.toThrow(APPEND_ONLY);
  });

  it("lets new entries through to the database", async () => {
    // No connection here: getting the connection error proves that the
    // hooks let the insert pass.
    await expect(new AuditLog(validEntry()).save()).rejects.not.toThrow(
      APPEND_ONLY
    );
  });

  it("has the TTL index for the retention", () => {
    expect(AuditLog.schema.indexes()).toContainEqual([
      { expiresAt: 1 },
      expect.objectContaining({ expireAfterSeconds: 0 }),
    ]);
  });
});
