import type { Model } from "mongoose";
import { NextRequest } from "next/server";
import { z } from "zod";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import type {
  ContentAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
  USER_UPLOAD_MAX_BYTES,
} from "@com.synergy/frontend-backend-dashboard/bunny";
import { issueUploadToken } from "@com.synergy/frontend-backend-dashboard/uploadToken";
import { PHOTO_PURPOSES } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { json } from "../../../_auth";
import { refuseWithoutRoom } from "../../../_limits";
import { refuseFieldUpload } from "../../../_customFields";
import { refusePhotoUpload } from "../../../_orderFiles";
import {
  badRequest,
  failed,
  forbidden,
  mayDoInContent,
  NO_DOCUMENTS_RIGHT,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { projectRoute } from "../../../_company";

/**
 * POST /api/dashboard/submits/:id/upload-token
 *
 * Upload token for dashboard uploads. Needs "Dokumente" in the step,
 * conversation or folder the file is meant for; without one of them the right
 * to write in the Anfrage. A photo with a `purpose` needs the right to tick
 * the task or to write down extra work instead, a file for an own field the
 * right to fill it in, something that was asked for only the person who was
 * asked. The browser PUTs the file to the Bunny Edge Script
 * with this token; the Bunny storage key stays there and is never sent to the
 * browser.
 *
 * Request:  { filename, contentType, size, stepId? | chatId? | vaultId?,
 *             purpose?, fieldId?, requestId? }
 * Response: { token, uploadUrl, path, contentType, expiresAt }
 *           (`path` has no leading slash; assets store it as `/${path}`)
 */

const id = z.string().regex(/^[0-9a-f]{24}$/i);

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().max(200).optional(),
  size: z.number().int().min(1).max(USER_UPLOAD_MAX_BYTES.dashboard),
  stepId: id.optional(),
  chatId: id.optional(),
  vaultId: id.optional(),
  /**
   * A photo for a task (with stepId) or for work on site; a file for an own
   * field of the project or the step.
   */
  purpose: z.enum([...PHOTO_PURPOSES, "field", "request"]).optional(),
  /** With the purpose "request": what it is handed over for. */
  requestId: id.optional(),
  /** With the purpose "field". */
  fieldId: z.string().max(40).optional(),
});

const TOKEN_TTL_SECONDS = 10 * 60; // 10 min

/** Where the file is meant to go; a folder or chat wins over its step. */
function placeOf(
  body: z.infer<typeof Body>
): { model: Model<any>; id: string; kind: SubmitContentKind } | null {
  if (body.vaultId) return { model: Vault, id: body.vaultId, kind: "assets" };
  if (body.chatId) return { model: Chat, id: body.chatId, kind: "messages" };
  if (body.stepId) return { model: Step, id: body.stepId, kind: "steps" };
  return null;
}

async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;

  const parsed = Body.safeParse(await readJsonBody(req));
  if (!parsed.success) return badRequest("Invalid body");
  const body = parsed.data;

  try {
    const place = placeOf(body);
    if (body.purpose === "field") {
      const refused = await refuseFieldUpload(gate, body);
      if (refused) return refused;
    } else if (body.purpose) {
      const refused = await refusePhotoUpload(gate, body.purpose, body);
      if (refused) return refused;
    } else if (place) {
      const content = await place.model
        .findOne({ _id: place.id, submitId: params.id }, "visibility members")
        .lean<ContentAccessShape>();
      if (!content) return notFound();
      if (!(await mayDoInContent(gate, content, "documents", place.kind))) {
        return forbidden(NO_DOCUMENTS_RIGHT);
      }
    } else if (!(await gate.mayWriteSubmit("assets"))) {
      return forbidden(NO_DOCUMENTS_RIGHT);
    }

    const full = await refuseWithoutRoom("storage", body.size);
    if (full) return full;

    const secret = process.env.UPLOAD_TOKEN_SECRET;
    let uploadUrl: string;
    try {
      uploadUrl = uploadEndpoint();
    } catch {
      uploadUrl = "";
    }
    if (!secret || !uploadUrl) {
      console.error(
        "upload-token: UPLOAD_TOKEN_SECRET or BUNNY_UPLOAD_ENDPOINT missing"
      );
      return json({ success: false, error: "Upload not configured" }, 500);
    }

    const path = buildUserUploadPath({
      companyId: currentCompanyId(),
      area: "dashboard",
      scopeKey: body.stepId ? `${params.id}-${body.stepId}` : params.id,
      filename: body.filename,
    });
    const contentType = normalizeUploadContentType(body.contentType);
    const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
    const token = await issueUploadToken(
      { path, contentType, maxBytes: body.size, exp: expiresAt },
      secret
    );
    return json({ token, uploadUrl, path, contentType, expiresAt });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "upload" });
