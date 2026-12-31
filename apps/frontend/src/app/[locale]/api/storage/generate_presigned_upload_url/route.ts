/**
 * POST /api/upload-url
 *
 * Issues a short-lived HMAC-signed token + the Bunny Edge Script endpoint.
 * The browser uses these to PUT the file directly to Bunny — no file body
 * ever passes through Vercel.
 *
 * This route runs in the Node runtime: the request limit counts in MongoDB,
 * and Mongoose needs TCP sockets, which the Edge runtime does not have.
 *
 * Request body: { filename, contentType, size, funnelSessionId }
 * Response:     { token, uploadUrl, path, expiresAt }
 *
 * The funnel works without a login, so the number of upload addresses per
 * sender and per day is limited (see RATE_LIMITS in the backend package).
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildUploadPath,
  uploadEndpoint,
} from "@com.synergy/frontend-backend-dashboard/bunny";
import { issueUploadToken } from "@com.synergy/frontend-backend-dashboard/uploadToken";
import { FUNNEL_SESSION_ID_PATTERN } from "@com.synergy/frontend-backend-dashboard/ownFiles";
import { normalizeInputContentType } from "@com.synergy/frontend-backend-dashboard/converter";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";

const Body = z.object({
  filename: z.string().min(1).max(300),
  contentType: z.string().max(200),
  size: z
    .number()
    .int()
    .min(1)
    .max(100 * 1024 * 1024), // 100 MB ceiling
  funnelSessionId: z.string().regex(FUNNEL_SESSION_ID_PATTERN),
});

const TOKEN_TTL_SECONDS = 10 * 60; // 10 min

async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  let parsed: z.infer<typeof Body>;
  try {
    parsed = Body.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "invalid_body", detail: String(err) },
      { status: 400 }
    );
  }

  const contentType = normalizeInputContentType(
    parsed.contentType,
    parsed.filename
  );

  if (!contentType) {
    return NextResponse.json(
      { error: "unsupported_content_type", contentType: parsed.contentType },
      { status: 415 }
    );
  }

  const limited = await limitReached("upload-url", req, params.locale);
  if (limited) return limited;

  const path = buildUploadPath({
    companyId: currentCompanyId(),
    funnelSessionId: parsed.funnelSessionId,
    filename: parsed.filename,
  });

  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const token = await issueUploadToken(
    {
      path,
      contentType,
      maxBytes: parsed.size,
      exp,
    },
    process.env.UPLOAD_TOKEN_SECRET!
  );

  return NextResponse.json({
    token,
    // Browser PUTs to `${uploadUrl}/${path}` — the Edge Script reads
    // path from the request URL since the token-bound path must match it.
    uploadUrl: uploadEndpoint(),
    path,
    contentType,
    expiresAt: exp,
  });
}

export const POST = publicRoute(handlePost);
