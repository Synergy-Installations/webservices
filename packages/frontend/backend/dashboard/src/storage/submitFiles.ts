/**
 * Files of an Anfrage: which paths belong to it and at which address the
 * dashboard shows them. Pure, for the browser and the server.
 *
 * The browser never gets an address of the storage. It asks
 * GET /api/dashboard/submits/:id/files, which checks the login and the rights.
 */

import { splitCompany } from "./companyFolder";

/** Where in an Anfrage a file hangs; decides which rights are checked. */
export const SUBMIT_FILE_KINDS = [
  /** Files of a step (`itemId`: step). */
  "step",
  /** Attachments in the chat of a step (`itemId`: step). */
  "step-messages",
  /** Attachments in a conversation (`itemId`: chat). */
  "chat",
  /** Files of a folder (`itemId`: vault). */
  "vault",
  /** What the customer sent with the questionnaire (no `itemId`). */
  "answers",
] as const;
export type SubmitFileKind = (typeof SUBMIT_FILE_KINDS)[number];

export interface SubmitFileRef {
  submitId: string;
  kind: SubmitFileKind;
  /** Step, chat or vault the file hangs in; not needed for "answers". */
  itemId?: string;
  /** `filePath` as it is stored. */
  filePath: string;
}

/** Address of a file of the contact form, for the office. */
export const contactFileUrl = (filePath: string): string =>
  `/api/dashboard/contact-files?${new URLSearchParams({ file: filePath })}`;

/**
 * Address of a stored file for the dashboard: `<img src>`, `<video src>` and
 * links. `download` saves the file under its own name instead of opening it.
 */
export function submitFileUrl(
  file: SubmitFileRef,
  options: { download?: boolean } = {}
): string {
  const query = new URLSearchParams({ kind: file.kind });
  if (file.itemId) query.set("item", file.itemId);
  query.set("file", file.filePath);
  if (options.download) query.set("download", "1");
  return `/api/dashboard/submits/${encodeURIComponent(file.submitId)}/files?${query}`;
}

/** Everything below these folders is customer data, the rest is the website. */
export const CUSTOMER_FILE_FOLDERS = ["user-upload", "funnel-uploads"] as const;

/** A stored path without the slash in front, or null if it is not a plain one. */
function plainPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  const path = value.replace(/^\/+/, "");
  // eslint-disable-next-line no-control-regex
  if (!path || /[\u0000-\u001f\\]/.test(path)) return null;
  const segments = path.split("/");
  return segments.some((part) => !part || part === "." || part === "..")
    ? null
    : path;
}

export function isCustomerFilePath(value: unknown): value is string {
  const path = plainPath(value);
  return (
    !!path &&
    CUSTOMER_FILE_FOLDERS.some((folder) => path.startsWith(`${folder}/`))
  );
}

/** Name of a folder below „dashboard/“: "<Anfrage>" or "<Anfrage>-<step>". */
export const isFolderOfSubmit = (folder: string, submitId: string): boolean =>
  /^[0-9a-f]{24}$/i.test(submitId) &&
  (folder === submitId ||
    folder.startsWith(`${submitId}-`) ||
    // Early uploads without a step.
    folder === `${submitId}undefined`);

/**
 * Was this path given out for this Anfrage (upload-token route,
 * storeSubmitFile)?
 */
export function isPathOfSubmit(value: unknown, submitId: string): boolean {
  const path = areaPath(value);
  if (!path) return false;
  const [root, area, folder, name, ...rest] = path.split("/");
  return (
    root === "user-upload" &&
    area === "dashboard" &&
    !!name &&
    rest.length === 0 &&
    isFolderOfSubmit(folder, submitId)
  );
}

/** The Anfrage this path was given out for, or null. */
export function submitOfPath(value: unknown): string | null {
  const submitId = areaPath(value)?.match(
    /^user-upload\/dashboard\/([0-9a-f]{24})/i
  )?.[1];
  return submitId && isPathOfSubmit(value, submitId) ? submitId : null;
}

/** A path that was given out for some Anfrage. */
export const isProjectFilePath = (value: unknown): value is string =>
  submitOfPath(value) !== null;

/** The path without the folder of a company, to see which area it is in. */
function areaPath(value: unknown): string | null {
  const path = plainPath(value);
  return path ? (splitCompany(path)?.path ?? null) : null;
}

/** A path the public forms may have written (contact form, questionnaire). */
function isPublicFormPath(path: string): boolean {
  return (
    path.startsWith("funnel-uploads/") ||
    path.startsWith("user-upload/funnel/") ||
    path.startsWith("user-upload/contact-form/")
  );
}

/** Files of the contact form belong to no Anfrage; only the office sees them. */
export const isContactFormPath = (path: string): boolean =>
  !!areaPath(path)?.startsWith("user-upload/contact-form/");

/** Uploaded with a questionnaire, so an Anfrage may be all that names it. */
export const isQuestionnaireFilePath = (value: unknown): value is string => {
  const path = areaPath(value);
  return !!path && isPublicFormPath(path) && !isContactFormPath(path);
};

/** „Plan.pdf“ of "…/synergy-upload-1a2b3c-Plan.pdf". */
export function uploadedFileName(path: string): string {
  const name = path.split("/").pop() ?? "";
  return name.replace(/^synergy-upload-[0-9a-z]+-/, "") || "Datei";
}

/**
 * Path of a file in the answers of the questionnaire. It is stored there as a
 * link (`downloadUrl`) and as `uid`. Only folders of the public forms count:
 * the answers come from the visitor's browser and must not name other files.
 */
export function answerFilePath(file: unknown): string | null {
  const { downloadUrl, uid } = (file ?? {}) as Record<string, unknown>;
  for (const value of [downloadUrl, uid]) {
    if (typeof value !== "string" || !value) continue;
    let path = value;
    if (/^https?:\/\//i.test(value)) {
      try {
        path = decodeURIComponent(new URL(value).pathname);
      } catch {
        continue;
      }
    }
    const plain = plainPath(path);
    const area = areaPath(plain);
    if (area && isPublicFormPath(area)) return `/${plain}`;
  }
  return null;
}

export interface AnswerFile {
  name: string;
  filePath: string;
}

/** Every file in the answers of an Anfrage. */
export function answerFiles(data: unknown): AnswerFile[] {
  const values = (value: unknown): any[] =>
    value && typeof value === "object"
      ? value instanceof Map
        ? Array.from(value.values())
        : Object.values(value)
      : [];
  return values(data).flatMap((question) =>
    values(question?.form).flatMap((form) => {
      const files = form?.selected?.selectedFiles;
      if (!Array.isArray(files)) return [];
      return files.flatMap((file) => {
        const filePath = answerFilePath(file);
        if (!filePath) return [];
        const name = typeof file?.name === "string" ? file.name : "";
        return [{ name: name || "Datei", filePath }];
      });
    })
  );
}

/**
 * Types a browser may show inside the dashboard. Everything else is only
 * offered for download: a web page or drawing with scripts would otherwise
 * run with the rights of the person who opens it.
 */
export function mayShowInBrowser(contentType: string | null): boolean {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (type === "application/pdf" || type === "text/plain") return true;
  return /^(image|video|audio)\/[\w.+-]+$/.test(type) && !type.includes("svg");
}

/** Content-Disposition with a readable name, safe against injected headers. */
export function contentDisposition(
  name: string,
  mode: "inline" | "attachment"
): string {
  // Array.from splits by character, so cutting never leaves half an emoji.
  const clean =
    Array.from(name)
      // eslint-disable-next-line no-control-regex
      .filter(
        (char) =>
          !/[\u0000-\u001f\u007f"\\\ud800-\udfff]/.test(char) || char.length > 1
      )
      .slice(0, 200)
      .join("") || "Datei";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(clean).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${mode}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
