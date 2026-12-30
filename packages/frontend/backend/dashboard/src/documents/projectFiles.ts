/**
 * All files of an Anfrage in one list, to choose from for papers and the
 * Abschlussmappe — pure. Reading them with the rights of a user is up to
 * projectFileStore.ts. Files of messages are left out on purpose.
 */
import type { StoredFile } from "../auth/submitInput";
import { isImageFile } from "../orders/orderFiles";
import { isObject, readText } from "../platform/inputs";
import { ownFileUrl } from "../storage/ownFiles";

/** Where a file hangs; decides who may read it. */
export type ProjectFileKind = "answers" | "step" | "task" | "extra" | "vault";

export interface ProjectFile {
  kind: ProjectFileKind;
  /** Step, extra service or folder; "" for the questionnaire. */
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
}

const FROM_QUESTIONNAIRE = "Fragebogen";

/**
 * Path of a file the customer sent with the questionnaire. It comes from
 * their browser: only links to our storage and the folders of the public
 * forms count.
 */
function answerPath(link: string): string | null {
  const url = ownFileUrl(link);
  if (!url) return null;
  try {
    const path = decodeURIComponent(new URL(url).pathname);
    return /^\/(funnel-uploads|user-upload\/funnel)\/[^\\]+$/.test(path) &&
      !path.split("/").includes("..")
      ? path
      : null;
  } catch {
    return null;
  }
}

const valuesOf = (value: unknown): unknown[] =>
  value instanceof Map
    ? Array.from(value.values())
    : isObject(value)
      ? Object.values(value)
      : [];

const answerFiles = (data: unknown): unknown[] =>
  valuesOf(data)
    .flatMap((question) => valuesOf((question as { form?: unknown })?.form))
    .flatMap((form) => {
      const files = (form as { selected?: { selectedFiles?: unknown } })
        ?.selected?.selectedFiles;
      return Array.isArray(files) ? files : [];
    })
    .flatMap((file) => {
      const filePath = answerPath(readText(file?.downloadUrl));
      return filePath ? [{ ...file, filePath }] : [];
    });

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
      if (!filePath || files.some((file) => file.filePath === filePath)) {
        continue;
      }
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
  return files;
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
