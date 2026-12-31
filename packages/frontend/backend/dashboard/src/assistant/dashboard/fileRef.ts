/**
 * How Claude names a file: a short key instead of the path in the storage.
 * It says where the file hangs; the rights are checked there again whenever
 * it is opened. Pure, server only.
 */
import { createHash } from "node:crypto";
import type { ProjectFileKind } from "../../documents/projectFiles";

/** Files of the project, attachments of messages, and not yet sorted ones. */
export type DashboardFileKind =
  | ProjectFileKind
  | "chat"
  | "step-messages"
  | "upload";

const KINDS: readonly DashboardFileKind[] = [
  "answers",
  "step",
  "task",
  "extra",
  "vault",
  "paper",
  "chat",
  "step-messages",
  "upload",
];

export interface FilePlace {
  submitId: string;
  kind: DashboardFileKind;
  /** Step, folder, conversation …; "" if there is none. */
  itemId: string;
}

const nameOf = (filePath: string): string =>
  createHash("sha256").update(filePath).digest("hex").slice(0, 16);

export const fileKey = (
  { submitId, kind, itemId }: FilePlace,
  filePath: string
): string => [submitId, kind, itemId || "-", nameOf(filePath)].join(".");

export function readFileKey(
  key: string
): (FilePlace & { isFile: (filePath: string) => boolean }) | null {
  const [submitId, kind, itemId, name, ...rest] = key.split(".");
  if (
    rest.length ||
    !/^[0-9a-f]{24}$/i.test(submitId) ||
    !(KINDS as readonly string[]).includes(kind) ||
    !/^(-|[0-9a-f]{24})$/i.test(itemId ?? "") ||
    !/^[0-9a-f]{16}$/.test(name ?? "")
  ) {
    return null;
  }
  return {
    submitId,
    kind: kind as DashboardFileKind,
    itemId: itemId === "-" ? "" : itemId,
    isFile: (filePath) => nameOf(filePath) === name,
  };
}
