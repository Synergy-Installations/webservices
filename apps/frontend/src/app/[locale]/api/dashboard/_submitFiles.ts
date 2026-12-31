import { NextRequest } from "next/server";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import FileAccess from "@com.synergy/frontend-backend-dashboard/models/fileAccess";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import type {
  AccessContext,
  ContentAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isFileOfCompany } from "@com.synergy/frontend-backend-dashboard/storage/companyFolder";
import {
  countsAsAccess,
  fileAccessUpdate,
} from "@com.synergy/frontend-backend-dashboard/storage/fileAccess";
import {
  fetchStoredFile,
  signedFileUrl,
} from "@com.synergy/frontend-backend-dashboard/storage/storedFiles";
import {
  answerFiles,
  contentDisposition,
  isPathOfSubmit,
  mayShowInBrowser,
  SubmitFileKind,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";

/**
 * Files of an Anfrage behind the login. Another area with its own rights
 * (documents, closing) checks them itself and then answers with
 * `sendStoredFile`, so that every file is opened and logged the same way.
 */

export interface FoundFile {
  name: string;
  filePath: string;
}

/** Plain sentences: a link opens the answer in a new tab. */
export const fileMessage = (text: string, status: number) =>
  new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

export const FILE_LOGIN = "Bitte melden Sie sich zuerst an.";
export const FILE_FORBIDDEN =
  "Für diese Datei fehlt Ihnen das Recht. Fragen Sie bitte im Büro nach.";
export const FILE_GONE = "Diese Datei gibt es nicht oder nicht mehr.";
const FILE_FAILED =
  "Die Datei konnte gerade nicht geladen werden. Bitte versuchen Sie es noch einmal.";

/** Which list a file hangs in, and whose visibility and members count. */
const HOLDERS: Record<
  Exclude<SubmitFileKind, "answers">,
  {
    content: SubmitContentKind;
    load: (submitId: string, itemId: string) => Promise<any>;
    find: (
      submitId: string,
      itemId: string,
      filePath: string,
      holder: any
    ) => Promise<{ name?: string } | undefined>;
  }
> = {
  step: {
    content: "steps",
    load: (submitId, itemId) =>
      Step.findOne(
        { _id: itemId, submitId },
        "visibility members assets"
      ).lean(),
    find: async (_submitId, _itemId, filePath, step) =>
      byPath(step.assets, filePath),
  },
  "step-messages": {
    content: "messages",
    load: (submitId, itemId) =>
      Step.findOne({ _id: itemId, submitId }, "visibility members").lean(),
    find: async (submitId, itemId, filePath) =>
      attachment({ submitId, stepId: itemId }, filePath),
  },
  chat: {
    content: "messages",
    load: (submitId, itemId) =>
      Chat.findOne({ _id: itemId, submitId }, "visibility members").lean(),
    find: async (submitId, itemId, filePath) =>
      attachment({ submitId, chatId: itemId }, filePath),
  },
  vault: {
    content: "assets",
    load: (submitId, itemId) =>
      Vault.findOne({ _id: itemId, submitId }, "visibility members").lean(),
    find: async (submitId, itemId, filePath) => {
      const entry = await Asset.findOne(
        { submitId, vaultId: itemId, "asset.filePath": filePath },
        "asset"
      ).lean<{ asset?: { name?: string } }>();
      return entry?.asset;
    },
  },
};

function byPath(
  files: { name?: string; filePath?: string }[] | null | undefined,
  filePath: string
) {
  return (files ?? []).find((file) => file?.filePath === filePath);
}

async function attachment(filter: Record<string, unknown>, filePath: string) {
  const message = await Message.findOne(
    { ...filter, "assets.filePath": filePath },
    "assets"
  ).lean<{ assets?: { name?: string; filePath?: string }[] }>();
  return byPath(message?.assets, filePath);
}

/**
 * The file, if it really hangs in this step, conversation or folder of this
 * Anfrage and the user may read it there; else the answer that ends the
 * request. `mayRead` is `canReadContent` for this user, `mayReadSubmit` the
 * check for the answers of the questionnaire.
 */
export async function findSubmitFile(input: {
  submitId: string;
  /** Answers of the questionnaire, only needed for "answers". */
  loadData: () => Promise<unknown>;
  kind: SubmitFileKind;
  itemId: string;
  filePath: string;
  mayRead: (
    content: ContentAccessShape,
    kind: SubmitContentKind
  ) => Promise<boolean>;
  mayReadSubmit: () => Promise<boolean>;
}): Promise<{ file: FoundFile } | { error: Response }> {
  const { submitId, kind, itemId, filePath } = input;
  if (kind === "answers") {
    if (!(await input.mayReadSubmit())) {
      return { error: fileMessage(FILE_FORBIDDEN, 403) };
    }
    const file = answerFiles(await input.loadData()).find(
      (answer) => answer.filePath === filePath
    );
    return file ? { file } : { error: fileMessage(FILE_GONE, 404) };
  }

  const holder = HOLDERS[kind];
  const content = await holder.load(submitId, itemId);
  if (!content) return { error: fileMessage(FILE_GONE, 404) };
  if (!(await input.mayRead(content, holder.content))) {
    return { error: fileMessage(FILE_FORBIDDEN, 403) };
  }
  const found = isPathOfSubmit(filePath, submitId)
    ? await holder.find(submitId, itemId, filePath, content)
    : undefined;
  return found
    ? { file: { name: found.name || "Datei", filePath } }
    : { error: fileMessage(FILE_GONE, 404) };
}

/** Writes who opened the file; a failure never keeps the file from opening. */
export async function logAccess(
  input: Omit<Parameters<typeof fileAccessUpdate>[0], "now">
): Promise<void> {
  const { filter, update } = fileAccessUpdate({ ...input, now: new Date() });
  const write = () => FileAccess.updateOne(filter, update, { upsert: true });
  try {
    await write().catch((error: { code?: number }) => {
      // Two pictures of one list at the same moment: the entry is there now.
      if (error?.code !== 11000) throw error;
      return write();
    });
  } catch (error) {
    console.error("File access could not be logged", error);
  }
}

/** Headers of the storage that matter to the browser; never its address. */
const PASSED_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "last-modified",
];

/**
 * Answers with a stored file. Call it only after the rights are checked. To
 * look at it, the browser is sent to a signed address that works for five
 * minutes; as long as there is no private zone, and for downloads (they need
 * the file's name), the file goes through the server.
 */
export async function sendStoredFile(
  req: NextRequest,
  input: {
    ctx: Pick<AccessContext, "dbUserId">;
    /** null: a file that belongs to no Anfrage. */
    submitId: string | null;
    /** SubmitFileKind or the kind of another area, for the log. */
    kind: string;
    itemId?: string | null;
    file: FoundFile;
    download?: boolean;
  }
): Promise<Response> {
  const { file, download } = input;
  // The path comes from the browser of whoever uploaded it.
  if (!isFileOfCompany(file.filePath, currentCompanyId())) {
    return fileMessage(FILE_GONE, 404);
  }
  const range = req.headers.get("range");
  if (countsAsAccess(range)) {
    await logAccess({
      submitId: input.submitId,
      dbUserId: input.ctx.dbUserId,
      kind: input.kind,
      itemId: input.itemId || null,
      filePath: file.filePath,
      fileName: file.name.slice(0, 500),
      action: download ? "download" : "view",
    });
  }

  try {
    const address = download ? null : await signedFileUrl(file.filePath);
    if (address) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: address,
          "Cache-Control": "private, max-age=60",
          "Referrer-Policy": "no-referrer",
        },
      });
    }

    const stored = await fetchStoredFile(file.filePath, {
      range,
      signal: req.signal,
    });
    if (stored.status === 404) return fileMessage(FILE_GONE, 404);
    if (![200, 206, 416].includes(stored.status)) {
      throw new Error(`Storage answered ${stored.status}`);
    }
    const headers = new Headers({
      "Cache-Control": download ? "no-store" : "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of PASSED_HEADERS) {
      const value = stored.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/octet-stream");
    }
    const inline = !download && mayShowInBrowser(headers.get("content-type"));
    headers.set(
      "Content-Disposition",
      contentDisposition(file.name, inline ? "inline" : "attachment")
    );
    return new Response(stored.body, { status: stored.status, headers });
  } catch (error) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    console.error("Stored file", error);
    return fileMessage(FILE_FAILED, 502);
  }
}
