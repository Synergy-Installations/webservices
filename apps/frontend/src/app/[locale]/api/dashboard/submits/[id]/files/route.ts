import { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  canReadContent,
  canReadSubmit,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  SUBMIT_FILE_KINDS,
  SubmitFileKind,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
} from "../../../_auth";
import {
  FILE_GONE,
  FILE_LOGIN,
  fileMessage,
  findSubmitFile,
  sendStoredFile,
} from "../../../_submitFiles";
import { projectRoute } from "../../../_company";

/** Large videos take a while through the server; 60 s fit every hosting plan. */
export const maxDuration = 60;

/**
 * GET /api/dashboard/submits/:id/files?kind=&item=&file=&download=1
 *
 * Opens a file of this Anfrage (address: `submitFileUrl`). Only for people
 * who are logged in and may read the step, conversation or folder the file
 * hangs in; 401 without a login, 403 without the right.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { userId } = getAuth(req);
  if (!userId) return fileMessage(FILE_LOGIN, 401);

  const query = req.nextUrl.searchParams;
  const kind = query.get("kind") as SubmitFileKind;
  const itemId = query.get("item") ?? "";
  const filePath = query.get("file") ?? "";
  if (
    !isDocumentId(params.id) ||
    !SUBMIT_FILE_KINDS.includes(kind) ||
    (kind !== "answers" && !isDocumentId(itemId)) ||
    !filePath
  ) {
    return fileMessage(FILE_GONE, 404);
  }

  await dbConnect();
  const submit = await Submit.findById(
    params.id,
    "emailAddress members visibility"
  ).lean<SubmitAccessShape>();
  if (!submit) return fileMessage(FILE_GONE, 404);

  const ctx = await getAccessContextForUserId(userId);
  const mayReadSubmit = () =>
    canReadSubmit(ctx, submit, () => getClerkEmailAddresses(userId));
  const found = await findSubmitFile({
    submitId: params.id,
    loadData: async () =>
      (await Submit.findById(params.id, "data").lean<{ data?: unknown }>())
        ?.data,
    kind,
    itemId,
    filePath,
    mayRead: (content, contentKind) =>
      canReadContent(ctx, content, contentKind, mayReadSubmit),
    mayReadSubmit,
  });
  if ("error" in found) return found.error;

  return sendStoredFile(req, {
    ctx,
    submitId: params.id,
    kind,
    itemId,
    file: found.file,
    download: query.get("download") === "1",
  });
}

export const GET = projectRoute(handleGet, { inClosed: true });
