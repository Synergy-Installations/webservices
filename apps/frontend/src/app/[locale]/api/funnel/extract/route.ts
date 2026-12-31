import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { tasks } from "@trigger.dev/sdk/v3";
import { z } from "zod";
import { getExtractionConfig } from "@com.synergy/frontend-backend-dashboard/funnelExtractionConfig";
import {
  FUNNEL_SESSION_ID_PATTERN,
  isFunnelUploadPath,
} from "@com.synergy/frontend-backend-dashboard/ownFiles";
import type { extractFromDocument } from "@com.synergy/frontend-backend-dashboard/trigger/extract";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { publicRoute } from "../../dashboard/_company";

export const runtime = "nodejs";
export const maxDuration = 30;

const DocumentBody = z.object({
  bunnyPath: z.string().min(1).max(500),
  filename: z.string().min(1).max(300),
  contentType: z.string().min(1).max(200),
});

const Body = z
  .object({
    funnelSessionId: z.string().regex(FUNNEL_SESSION_ID_PATTERN),
    documents: z.array(DocumentBody).min(1).max(20).optional(),
    bunnyPath: z.string().min(1).max(500).optional(),
    filename: z.string().min(1).max(300).optional(),
    contentType: z.string().min(1).max(200).optional(),
    extractionQuestionUid: z.string().min(1).max(200),
    extractionFormUid: z.string().min(1).max(200),
    options: z
      .object({
        selfConsistencySamples: z.number().int().min(0).max(5).optional(),
        runVerifier: z.boolean().optional(),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.documents?.length) return;
    if (value.bunnyPath && value.filename && value.contentType) return;

    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Provide documents[] or bunnyPath/filename/contentType.",
    });
  });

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

  const documents = parsed.documents ?? [
    {
      bunnyPath: parsed.bunnyPath!,
      filename: parsed.filename!,
      contentType: parsed.contentType!,
    },
  ];

  // Only files that were uploaded in this questionnaire.
  const companyId = currentCompanyId();
  if (
    !documents.every((document) =>
      isFunnelUploadPath(document.bunnyPath, parsed.funnelSessionId, companyId)
    )
  ) {
    return NextResponse.json({ error: "invalid_path" }, { status: 400 });
  }

  let extractionConfig;
  try {
    extractionConfig = getExtractionConfig({
      locale: params.locale,
      extractionQuestionUid: parsed.extractionQuestionUid,
      extractionFormUid: parsed.extractionFormUid,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "missing_extraction_config", detail: String(err) },
      { status: 400 }
    );
  }

  const limited = await limitReached("funnel-extract", req, params.locale);
  if (limited) return limited;

  const documentHash = crypto
    .createHash("sha256")
    .update(
      documents
        .map((document) => document.bunnyPath)
        .sort()
        .join("|")
    )
    .digest("hex")
    .slice(0, 32);
  const idempotencyKey = `${parsed.funnelSessionId}::${documentHash}`;
  const handle = await tasks.trigger<typeof extractFromDocument>(
    "extract-from-document",
    {
      companyId,
      funnelSessionId: parsed.funnelSessionId,
      documents,
      extractionConfig,
      options: parsed.options,
    },
    { idempotencyKey, idempotencyKeyTTL: "1h" }
  );

  return NextResponse.json({
    runId: handle.id,
    publicAccessToken: (handle as any).publicAccessToken,
  });
}

export const POST = publicRoute(handlePost);
