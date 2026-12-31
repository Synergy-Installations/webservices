import { NextRequest } from "next/server";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import {
  ORDER_FILE_KINDS,
  OrderFileKind,
} from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { requireFeature } from "../../../_features";
import { FILE_FEATURE, findOrderFile } from "../../../_orderFiles";
import {
  FILE_GONE,
  FILE_LOGIN,
  fileMessage,
  sendStoredFile,
} from "../../../_submitFiles";
import { openSubmitForWrite } from "../../../_submitWrite";
import { projectRoute } from "../../../_company";

export const maxDuration = 60;

/**
 * GET /api/dashboard/submits/:id/order-files?kind=&item=&file=&download=1
 *
 * Opens a photo of a task, of extra work or of a paper, or a file of the
 * Abschlussmappe (address: `orderFileUrl`). Whoever may not see it gets the
 * same answer as if it did not exist.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const query = req.nextUrl.searchParams;
  const kind = query.get("kind") as OrderFileKind;
  const itemId = query.get("item") ?? "";
  const filePath = query.get("file") ?? "";
  if (
    !ORDER_FILE_KINDS.includes(kind) ||
    (kind !== "handover" && !isDocumentId(itemId)) ||
    !filePath
  ) {
    return fileMessage(FILE_GONE, 404);
  }

  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) {
    const { status } = gate.error;
    return fileMessage(status === 401 ? FILE_LOGIN : FILE_GONE, status);
  }
  const { ctx, submit, submitId, getEmailAddresses } = gate;
  const mayRead = await canReadSubmit(ctx, submit, getEmailAddresses);
  if (!mayRead || (await requireFeature(FILE_FEATURE[kind]))) {
    return fileMessage(FILE_GONE, 404);
  }
  const file = await findOrderFile(gate, kind, itemId, filePath);
  if (!file) return fileMessage(FILE_GONE, 404);
  return sendStoredFile(req, {
    ctx,
    submitId,
    kind,
    itemId,
    file,
    download: query.get("download") === "1",
  });
}

export const GET = projectRoute(handleGet, { inClosed: true });
