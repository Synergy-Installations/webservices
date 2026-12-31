import { todayInVienna } from "../platform/inputs";

/** Rules of the log "who opened which file" (model: db/models/fileAccess). */

export const FILE_ACCESS_ACTIONS = ["view", "download"] as const;
export type FileAccessAction = (typeof FILE_ACCESS_ACTIONS)[number];

/** How long an entry is kept after the last time the file was opened. */
export const FILE_ACCESS_RETENTION_DAYS = 90;

/**
 * A video player asks for one file in many parts. Only the first part counts,
 * otherwise watching once would look like opening it a hundred times.
 */
export function countsAsAccess(range: string | null | undefined): boolean {
  return !range || /^bytes=0-/.test(range.trim());
}

/** Filter and update of the entry of this person, file and day. */
export function fileAccessUpdate(input: {
  submitId: string | null;
  dbUserId: string;
  kind: string;
  itemId: string | null;
  filePath: string;
  fileName: string;
  action: FileAccessAction;
  now: Date;
}): {
  filter: Record<string, unknown>;
  update: Record<string, Record<string, unknown>>;
} {
  const { submitId, dbUserId, filePath, action, now } = input;
  return {
    filter: {
      submitId,
      filePath,
      dbUserId,
      action,
      day: todayInVienna(now),
    },
    update: {
      $setOnInsert: { firstAt: now },
      $set: {
        kind: input.kind,
        itemId: input.itemId,
        fileName: input.fileName,
        lastAt: now,
        expiresAt: new Date(
          now.getTime() + FILE_ACCESS_RETENTION_DAYS * 24 * 60 * 60 * 1000
        ),
      },
      $inc: { count: 1 },
    },
  };
}
