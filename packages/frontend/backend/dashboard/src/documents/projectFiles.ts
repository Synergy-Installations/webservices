/**
 * All files of an Anfrage in one list, to choose from for papers and the
 * Abschlussmappe — pure. Reading them with the rights of a user is up to
 * projectFileStore.ts. Files of messages are left out on purpose.
 */
import type { StoredFile } from "../auth/submitInput";
import { isImageFile, orderFileUrl } from "../orders/orderFiles";
import { isObject, readText } from "../platform/inputs";
import {
  answerFiles,
  isPathOfSubmit,
  submitFileUrl,
} from "../storage/submitFiles";

/** Where a file hangs; decides who may read it. */
export type ProjectFileKind =
  | "answers"
  | "step"
  | "task"
  | "extra"
  | "vault"
  | "paper"
  | "signed";

export interface ProjectFile {
  kind: ProjectFileKind;
  /** Step, extra service, folder or paper; "" for the questionnaire. */
  itemId: string;
  name: string;
  /** Identifies the file. */
  filePath: string;
  size?: number;
  type?: string;
  createdAt?: StoredFile["createdAt"];
  isImage: boolean;
  /** Step or folder it is from, to sort and to read. */
  source: string;
}

export interface FileSources {
  submitId: string;
  /** Answers of the questionnaire. */
  data: unknown;
  steps: {
    _id: unknown;
    title: string;
    assets?: unknown[] | null;
    /** Only for those who may see tasks. */
    tasks?: { photos?: unknown[] | null }[] | null;
  }[];
  services: { _id: unknown; photos?: unknown[] | null }[];
  vaults: { _id: unknown; title: string; files: unknown[] }[];
  /** Released papers with their PDF. */
  papers: { _id: unknown; pdf?: unknown }[];
  /** Signed on the screen, with their PDF. */
  signed?: { _id: unknown; pdf?: unknown }[];
}

const FROM_QUESTIONNAIRE = "Fragebogen";

/** The questionnaire first, then step by step, then the folders. */
export function projectFiles(sources: FileSources): ProjectFile[] {
  const files: ProjectFile[] = [];
  const add = (
    kind: ProjectFileKind,
    itemId: unknown,
    source: string,
    entries: readonly unknown[] | null | undefined
  ) => {
    for (const entry of entries ?? []) {
      if (!isObject(entry)) continue;
      const filePath = readText(entry.filePath);
      const name = readText(entry.name) || "Datei";
      // The list of a step comes from a browser: a path of another Anfrage
      // does not count. `answerFiles` has checked its own.
      const isOwn =
        kind === "answers" || isPathOfSubmit(filePath, sources.submitId);
      if (!isOwn || files.some((file) => file.filePath === filePath)) continue;
      const type = readText(entry.type) || undefined;
      files.push({
        kind,
        itemId: itemId ? String(itemId) : "",
        name,
        filePath,
        size: typeof entry.size === "number" ? entry.size : undefined,
        type,
        createdAt: entry.createdAt as StoredFile["createdAt"],
        isImage: isImageFile({ name, type }),
        source,
      });
    }
  };

  add("answers", "", FROM_QUESTIONNAIRE, answerFiles(sources.data));
  for (const step of sources.steps) {
    add("step", step._id, step.title, step.assets);
    for (const task of step.tasks ?? []) {
      add("task", step._id, step.title, task.photos);
    }
  }
  for (const service of sources.services) {
    add("extra", service._id, "Zusatzleistungen", service.photos);
  }
  for (const vault of sources.vaults) {
    add("vault", vault._id, vault.title, vault.files);
  }
  for (const paper of sources.papers) {
    add("paper", paper._id, "Unterlagen", [paper.pdf]);
  }
  for (const signed of sources.signed ?? []) {
    add("signed", signed._id, "Unterschrieben", [signed.pdf]);
  }
  return files;
}

/** Where the dashboard opens it, with the rights of the place it hangs in. */
export function projectFileUrl(
  submitId: string,
  { kind, itemId, filePath }: Pick<ProjectFile, "kind" | "itemId" | "filePath">
): string {
  return kind === "task" ||
    kind === "extra" ||
    kind === "paper" ||
    kind === "signed"
    ? orderFileUrl({ submitId, kind, itemId, filePath })
    : submitFileUrl({ submitId, kind, itemId, filePath });
}

/** Back to the form files are stored in. */
export const storedFileOf = ({
  name,
  filePath,
  size,
  type,
  createdAt,
}: ProjectFile): StoredFile => ({
  name,
  filePath,
  ...(size === undefined ? {} : { size }),
  ...(type === undefined ? {} : { type }),
  ...(createdAt ? { createdAt } : {}),
});
