/**
 * POST /api/storage/upload-token
 *
 * Upload token for the public, non-LLM uploads (contact form and the funnel
 * "file-upload" step). Same mechanism as `generate_presigned_upload_url`:
 * the browser receives a short-lived HMAC token and PUTs the file to the
 * Bunny Edge Script, which alone holds the storage key. The key itself never
 * reaches the browser.
 *
 * Unlike the LLM route this accepts any well-formed content type (photos,
 * plans, videos …), but caps anonymous uploads at USER_UPLOAD_MAX_BYTES.public
 * and counts them (`rateLimit/limits.ts`).
 *
 * Request:  { filename, contentType, size, area: "contact-form" | "funnel", scopeKey }
 * Response: { token, uploadUrl, path, contentType, expiresAt }
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
  USER_UPLOAD_MAX_BYTES,
} from "@com.synergy/frontend-backend-dashboard/bunny";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { issueUploadToken } from "@com.synergy/frontend-backend-dashboard/uploadToken";
import { publicRoute } from "../../dashboard/_company";

// Not "edge": the limit is counted in MongoDB.
export const runtime = "nodejs";

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().max(200).optional(),
  size: z.number().int().min(1).max(USER_UPLOAD_MAX_BYTES.public),
  area: z.enum(["contact-form", "funnel"]),
  scopeKey: z.string().min(1).max(200),
});

const TOKEN_TTL_SECONDS = 10 * 60; // 10 min

async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  let parsed: z.infer<typeof Body>;
  try {
    parsed = Body.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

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
    return NextResponse.json(
      { error: "upload_not_configured" },
      { status: 500 }
    );
  }

  const limited = await limitReached("form-upload", req, params.locale);
  if (limited) return limited;

  const path = buildUserUploadPath({
    companyId: currentCompanyId(),
    area: parsed.area,
    scopeKey: parsed.scopeKey,
    filename: parsed.filename,
  });
  const contentType = normalizeUploadContentType(parsed.contentType);
  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const token = await issueUploadToken(
    { path, contentType, maxBytes: parsed.size, exp: expiresAt },
    secret
  );

  return NextResponse.json({ token, uploadUrl, path, contentType, expiresAt });
}

export const POST = publicRoute(handlePost);
