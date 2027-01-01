/** In whose name an „Ablauf“ acts, and ids that stay the same. Server only. */
import { createHash } from "node:crypto";
import { PROCESS_ACTOR_ID } from "../auth/audit";
import type { ActionOrigin } from "../builder/ruleActions";
import type { AuditActor } from "../platform/auditStore";

/** 24 hex digits: the same for the same run, block and thing. */
export const stableId = (...parts: readonly string[]): string =>
  createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 24);

const stableUuid = (...parts: readonly string[]): string =>
  createHash("sha256")
    .update(parts.join("\n"))
    .digest("hex")
    .slice(0, 32)
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, "$1-$2-4$3-8$4-$5");

export const PROCESS_ACTOR = (processId: string): AuditActor => ({
  userId: `process:${processId}`,
  dbUserId: PROCESS_ACTOR_ID,
});

export const processOrigin = (
  {
    runId,
    processId,
    name,
  }: { runId: string; processId: string; name: string },
  blockId: string,
  /** Who clicked on the card; else it happens by itself. */
  person?: AuditActor
): ActionOrigin => ({
  key: `process:${processId}`,
  words: `Ablauf „${name}“`,
  actor: person ?? PROCESS_ACTOR(processId),
  asks: "process",
  newId: () => stableUuid(runId, blockId),
});
