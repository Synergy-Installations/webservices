import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
  USER_UPLOAD_MAX_BYTES,
} from "@com.synergy/frontend-backend-dashboard/bunny";
import { issueUploadToken } from "@com.synergy/frontend-backend-dashboard/uploadToken";
import { requireUser, getClerkEmailAddresses, json } from "../../../_auth";

/**
 * POST /api/dashboard/submits/:id/upload-token
 *
 * Upload token for dashboard uploads (step and chat attachments, project
 * files, vaults). Everyone who may read the Submit may upload to it — the
 * same people who see the upload fields today. The browser PUTs the file to
 * the Bunny Edge Script with this token; the Bunny storage key stays there
 * and is never sent to the browser.
 *
 * Request:  { filename, contentType, size, stepId? }
 * Response: { token, uploadUrl, path, contentType, expiresAt }
 *           (`path` has no leading slash; assets store it as `/${path}`)
 */

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().max(200).optional(),
  size: z.number().int().min(1).max(USER_UPLOAD_MAX_BYTES.dashboard),
  stepId: z.string().max(64).optional(),
});

const TOKEN_TTL_SECONDS = 10 * 60; // 10 min

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return json({ success: false, error: "Invalid body" }, 400);
  }
  if (body.stepId && !isValidObjectId(body.stepId)) {
    return json({ success: false, error: "Invalid stepId" }, 400);
  }

  const submit = await Submit.findById(params.id)
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<any>();
  if (!submit) return json({ success: false, error: "Not found" }, 404);

  const allowed = await canReadSubmit(ctx, submit, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  if (!allowed) return json({ success: false, error: "Forbidden" }, 403);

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
}
