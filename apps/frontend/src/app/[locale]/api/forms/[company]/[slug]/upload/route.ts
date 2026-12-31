import { NextRequest } from "next/server";
import { requireRoom } from "@com.synergy/frontend-backend-dashboard/billing/limits";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
} from "@com.synergy/frontend-backend-dashboard/bunny";
import { findQuestion } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { fileProblem } from "@com.synergy/frontend-backend-dashboard/forms/files";
import { visitFolder } from "@com.synergy/frontend-backend-dashboard/forms/visit";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { readText } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { issueUploadToken } from "@com.synergy/frontend-backend-dashboard/uploadToken";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";
import { openVisit, refuseForm } from "../../../_ownForm";

type Params = { params: { slug: string } };

const TOKEN_TTL_SECONDS = 10 * 60;

/**
 * Lets one file in: { visit, question, filename, contentType, size }. Answers
 * with a short-lived token for the storage, like upload-token of the website,
 * but only for a question that asks for files, and only its kinds and sizes.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openVisit(req, params.slug);
  if ("error" in opened) return opened.error;
  const { form, visit, body, rules, words } = opened;
  const name = readText(body.filename).slice(0, 200);
  const size = typeof body.size === "number" ? Math.round(body.size) : 0;
  const type = readText(body.contentType);
  const question = findQuestion(
    form.definition,
    readText(body.question)
  )?.question;
  if (question?.kind !== "files" || !name) return refuseForm("Not valid");
  const problem = fileProblem(
    { name, size, type },
    question.fileKinds,
    rules.maxFileMb
  );
  if (problem) {
    return refuseForm(words(problem, { name, limit: rules.maxFileMb }));
  }
  const { allowed } = await checkRateLimit("own-form-upload", req.headers);
  if (!allowed) return refuseForm(words("tooMany"), 429);
  try {
    const secret = process.env.UPLOAD_TOKEN_SECRET;
    if (!secret) throw new Error("UPLOAD_TOKEN_SECRET is missing");
    // The visitor cannot do anything about it, so without the reason.
    if (await requireRoom("storage", size)) throw new Error("NO_STORAGE_LEFT");
    const path = buildUserUploadPath({
      companyId: currentCompanyId(),
      area: "funnel",
      scopeKey: visitFolder(visit),
      filename: name,
    });
    const contentType = normalizeUploadContentType(type);
    const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
    const token = await issueUploadToken(
      { path, contentType, maxBytes: size, exp: expiresAt },
      secret
    );
    return json({
      token,
      uploadUrl: uploadEndpoint(),
      path,
      contentType,
      expiresAt,
    });
  } catch (error) {
    console.error("OWN_FORM_UPLOAD_FAILED", error);
    return refuseForm(words("fileFailed", { name }), 500);
  }
}

export const POST = formRoute(handlePost);
