/**
 * PDFs, images and lists in a conversation. The history only holds a reference; the
 * content is loaded again for every request. Claude must always get the same:
 * a file that has changed or gone is replaced by a fixed note, for good.
 * Server only.
 */
import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { withoutContactData } from "./redact";

export interface AssistantFile {
  /** Whatever `loadFile` needs to find it again. */
  id: string;
  name: string;
  mediaType: string;
}

/** Null if it no longer exists or may not be read. Of a list: its text. */
export type LoadFile = (file: AssistantFile) => Promise<Uint8Array | null>;

/** Stands in the history where the file belongs. */
export interface FileBlock extends AssistantFile {
  type: "assistant_file";
  bytes: number;
  sha256: string;
}

/**
 * Claude takes 10 MB per image after encoding (a third more), 32 MB per
 * request and full-size pictures only up to 20 of them.
 */
export const FILE_LIMITS = {
  bytes: 7 * 1024 * 1024,
  allBytes: 15 * 1024 * 1024,
  count: 20,
} as const;

const PDF = "application/pdf";
const IMAGES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGES)[number];
const isImage = (type: string): type is ImageType =>
  (IMAGES as readonly string[]).includes(type);

/**
 * Excel, CSV and Word: Claude gets the first rows of them as text. Whoever
 * loads the file makes it (dataImport/listText.ts): this file also belongs to
 * the assistant on the website, which reaches nothing of the dashboard.
 */
export const LIST_FILE = "text/x-list";

/** Can Claude look at this kind of file? */
export const isReadableFile = (mediaType: string): boolean =>
  mediaType === PDF || mediaType === LIST_FILE || isImage(mediaType);

const GONE = "[Diese Datei ist nicht mehr verfügbar.]";

/** What stands in the request for it: base64, or the text of a list. */
const contentFor = ({ mediaType }: AssistantFile, bytes: Uint8Array) =>
  Buffer.from(bytes).toString(mediaType === LIST_FILE ? "utf8" : "base64");

const hashOf = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

export type FileContent =
  | Anthropic.Beta.BetaTextBlockParam
  | Anthropic.Beta.BetaImageBlockParam
  | Anthropic.Beta.BetaRequestDocumentBlock;

export interface FileShelf {
  /** A new file for the history, or a sentence why it cannot be read. */
  add(file: AssistantFile): Promise<FileBlock | { problem: string }>;
  /** What Claude gets for a file of the history. */
  contentOf(block: FileBlock): Promise<FileContent>;
  /** `id`s that are replaced by the note from now on; to be stored. */
  gone(): string[];
}

/** `present`: the files the history already holds, `gone` as stored. */
export function fileShelf(
  load: LoadFile | undefined,
  present: readonly FileBlock[],
  gone: readonly string[] = []
): FileShelf {
  const encoded = new Map<string, string>();
  const missing = new Set(gone);
  let count = present.length;
  let allBytes = present.reduce((sum, { bytes }) => sum + bytes, 0);

  const loaded = async (file: AssistantFile): Promise<Uint8Array | null> => {
    if (!load) return null;
    try {
      return await load(file);
    } catch (error) {
      console.error("ASSISTANT_FILE_NOT_LOADED", error);
      return null;
    }
  };

  return {
    async add(file) {
      if (!isReadableFile(file.mediaType)) {
        return { problem: "Lesbar sind nur PDF und Bilder (JPG, PNG, WebP)." };
      }
      if (count >= FILE_LIMITS.count) {
        return {
          problem: `In einem Gespräch sind höchstens ${FILE_LIMITS.count} Dateien möglich.`,
        };
      }
      const bytes = await loaded(file);
      if (!bytes?.byteLength) {
        return { problem: "Die Datei lässt sich nicht öffnen." };
      }
      if (
        bytes.byteLength > FILE_LIMITS.bytes ||
        allBytes + bytes.byteLength > FILE_LIMITS.allBytes
      ) {
        return { problem: "Die Datei ist zu groß zum Lesen." };
      }
      count += 1;
      allBytes += bytes.byteLength;
      encoded.set(file.id, contentFor(file, bytes));
      return {
        type: "assistant_file",
        id: file.id,
        name: file.name,
        mediaType: file.mediaType,
        bytes: bytes.byteLength,
        sha256: hashOf(bytes),
      };
    },

    async contentOf(block) {
      if (missing.has(block.id)) return { type: "text", text: GONE };
      let data = encoded.get(block.id);
      if (data === undefined) {
        const bytes = (await loaded(block)) ?? (await loaded(block));
        if (!bytes || hashOf(bytes) !== block.sha256) {
          missing.add(block.id);
          return { type: "text", text: GONE };
        }
        data = contentFor(block, bytes);
        encoded.set(block.id, data);
      }
      if (block.mediaType === LIST_FILE) return { type: "text", text: data };
      return isImage(block.mediaType)
        ? {
            type: "image",
            source: { type: "base64", media_type: block.mediaType, data },
          }
        : {
            type: "document",
            title: withoutContactData(block.name).slice(0, 200),
            source: { type: "base64", media_type: PDF, data },
          };
    },

    gone: () => Array.from(missing),
  };
}
