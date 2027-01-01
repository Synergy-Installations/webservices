import type { NextRequest } from "next/server";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import {
  type DashboardFileKind,
  readFileKey,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import { findUpload } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/uploads";
import {
  type AssistantFile,
  FILE_LIMITS,
  LIST_FILE,
  type LoadFile,
} from "@com.synergy/frontend-backend-dashboard/assistant/files";
import { ToolError } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  isListFile,
  listText,
} from "@com.synergy/frontend-backend-dashboard/dataImport/listText";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { readStoredFile } from "@com.synergy/frontend-backend-dashboard/storage/storedFiles";
import { inspectFile } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/inspectFile";
import { filesForUser } from "../_projectFiles";
import { GET as orderFilesRoute } from "../submits/[id]/order-files/route";
import { GET as filesRoute } from "../submits/[id]/files/route";
import { callRoute, ifAllowed, projectOf, type ToolContext } from "./_context";
import { whereItBelongs } from "./_elsewhere";
import type { AssistantGate } from "./_open";

export interface FoundFile {
  submitId: string;
  kind: DashboardFileKind;
  itemId: string;
  name: string;
  filePath: string;
  size?: number;
  type?: string;
}

const ORDER_KINDS: readonly DashboardFileKind[] = ["task", "extra", "paper"];

async function attachments(
  place: Record<string, unknown>
): Promise<{ name?: string; filePath?: string }[]> {
  const messages = await Message.find(
    { ...place, deletedAt: null, "assets.0": { $exists: true } },
    "assets"
  ).lean<{ assets?: { name?: string; filePath?: string }[] }[]>();
  return messages.flatMap(({ assets }) => assets ?? []);
}

/** `work` for a file, in the company its project belongs to. */
const atFile = async <T>(
  context: ToolContext,
  key: string,
  work: (context: ToolContext) => Promise<T>
): Promise<T | null> => {
  const ref = readFileKey(key);
  return ref && ifAllowed(whereItBelongs(context, ref.submitId, work));
};

/** The file behind a key, if it is still where the key says; else null. */
export const findFile = (
  context: ToolContext,
  key: string
): Promise<FoundFile | null> =>
  atFile(context, key, (there) => findHere(there, key));

async function findHere(
  context: ToolContext,
  key: string
): Promise<FoundFile | null> {
  const ref = readFileKey(key);
  if (!ref) return null;
  const { submitId, kind, itemId, isFile } = ref;
  const gate = await ifAllowed(projectOf(context, submitId));
  if (!gate) return null;

  if (kind === "upload") {
    const file = await findUpload(
      { submitId, ownerId: context.ctx.dbUserId },
      itemId
    );
    return file && isFile(file.filePath)
      ? { ...file, submitId, kind, itemId }
      : null;
  }
  if (kind === "chat" || kind === "step-messages") {
    const file = (
      await attachments({
        submitId,
        ...(kind === "chat" ? { chatId: itemId } : { stepId: itemId }),
      })
    ).find(({ filePath }) => filePath && isFile(filePath));
    return file?.filePath
      ? {
          submitId,
          kind,
          itemId,
          name: file.name || "Datei",
          filePath: file.filePath,
        }
      : null;
  }
  const file = (await filesForUser(gate)).find(
    (entry) =>
      entry.kind === kind && entry.itemId === itemId && isFile(entry.filePath)
  );
  return file ? { ...file, submitId } : null;
}

/** More than that Claude does not get, so it is not even fetched. */
async function bytesOf(response: Response): Promise<Uint8Array | null> {
  if (Number(response.headers.get("content-length")) > FILE_LIMITS.bytes) {
    throw new ToolError("Die Datei ist zu groß zum Lesen.");
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * The content, through the route that opens the file on the page: it checks
 * the rights of the person and writes down who has opened it.
 */
async function open(
  context: ToolContext,
  { submitId, kind, itemId, filePath }: FoundFile
): Promise<Uint8Array | null> {
  // Only the person who has uploaded it gets here (`findFile`).
  if (kind === "upload") return (await readStoredFile(filePath)).bytes;
  const isOrderFile = ORDER_KINDS.includes(kind);
  const response = await callRoute(
    context,
    isOrderFile ? orderFilesRoute : filesRoute,
    {
      path: `submits/${submitId}/${isOrderFile ? "order-files" : "files"}`,
      params: { id: submitId },
      query: { kind, item: itemId || undefined, file: filePath },
    }
  );
  // The page would be sent to the storage; the rights are checked by now.
  if (response.status === 302) return (await readStoredFile(filePath)).bytes;
  return response.ok ? bytesOf(response) : null;
}

/** For the conversation: files are loaded anew for every request. */
const loadFileFor = (context: ToolContext): LoadFile => {
  const loaded = new Map<string, Promise<Uint8Array | null>>();
  const bytesFor = (id: string) => {
    const known = loaded.get(id);
    if (known) return known;
    const loading = atFile(context, id, async (there) => {
      const file = await findHere(there, id);
      return file && open(there, file);
    });
    loaded.set(id, loading);
    return loading;
  };
  return async ({ id, name, mediaType }) => {
    const bytes = await bytesFor(id);
    if (!bytes || mediaType !== LIST_FILE) return bytes;
    const read = listText(name, bytes);
    return "text" in read ? new TextEncoder().encode(read.text) : null;
  };
};

/** What the tools get to know for one answer. */
export function toolContext(
  { ctx, role, place: { submitId } }: AssistantGate,
  {
    req,
    locale,
    text,
    isApp = false,
  }: { req: NextRequest; locale: string; text: string; isApp?: boolean }
): ToolContext {
  const context: ToolContext = {
    req,
    locale,
    ctx,
    role,
    submitId,
    question: text,
    isApp,
    seen: new Map(),
    loadFile: (file) => load(file),
  };
  const load = loadFileFor(context);
  return context;
}

/** Checked before it goes into the conversation; it stays there for good. */
export async function readableFile(
  context: ToolContext,
  key: string
): Promise<{ file: AssistantFile } | { name: string; problem: string }> {
  const found = await findFile(context, key);
  if (!found) {
    return { name: "Datei", problem: "Diese Datei gibt es hier nicht." };
  }
  const { name } = found;
  if (found.size && found.size > FILE_LIMITS.bytes) {
    return { name, problem: "Die Datei ist zu groß zum Lesen." };
  }
  try {
    const bytes = await context.loadFile({ id: key, name, mediaType: "" });
    if (!bytes?.byteLength) {
      return { name, problem: "Die Datei lässt sich nicht öffnen." };
    }
    if (bytes.byteLength > FILE_LIMITS.bytes) {
      return { name, problem: "Die Datei ist zu groß zum Lesen." };
    }
    if (isListFile(name, bytes) && (await isFeatureOn("dataImport"))) {
      const read = listText(name, bytes);
      return "problem" in read
        ? { name, problem: read.problem }
        : { file: { id: key, name, mediaType: LIST_FILE } };
    }
    const checked = inspectFile(bytes);
    return "problem" in checked
      ? { name, problem: checked.problem }
      : { file: { id: key, name, mediaType: checked.mediaType } };
  } catch (error) {
    if (error instanceof ToolError) return { name, problem: error.message };
    console.error("ASSISTANT_FILE_NOT_OPENED", error);
    return { name, problem: "Die Datei lässt sich nicht öffnen." };
  }
}
