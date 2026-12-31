import { NextRequest } from "next/server";
import {
  hasAnyRight,
  STAFF_RIGHTS,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  isContactFormPath,
  uploadedFileName,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { getCurrentUser } from "../_auth";
import {
  FILE_FORBIDDEN,
  FILE_GONE,
  FILE_LOGIN,
  fileMessage,
  sendStoredFile,
} from "../_submitFiles";
import { companyRoute } from "../_company";

export const maxDuration = 60;

/**
 * GET /api/dashboard/contact-files?file=
 *
 * Opens a file somebody sent with the contact form (address:
 * `contactFileUrl`). It belongs to no Anfrage, so only the office may.
 */
async function handleGet(req: NextRequest) {
  const ctx = await getCurrentUser(req);
  if (!ctx) return fileMessage(FILE_LOGIN, 401);
  if (!hasAnyRight(ctx.accessRights, STAFF_RIGHTS)) {
    return fileMessage(FILE_FORBIDDEN, 403);
  }
  const filePath = req.nextUrl.searchParams.get("file") ?? "";
  if (!isContactFormPath(filePath)) return fileMessage(FILE_GONE, 404);

  return sendStoredFile(req, {
    ctx,
    submitId: null,
    kind: "contact-form",
    file: { name: uploadedFileName(filePath), filePath },
  });
}

export const GET = companyRoute(handleGet, { inClosed: true });
