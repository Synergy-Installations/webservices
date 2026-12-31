import { NextRequest } from "next/server";
import { findSigned } from "@com.synergy/frontend-backend-dashboard/documents/signatureStore";
import { signedFilename } from "@com.synergy/frontend-backend-dashboard/documents/signedPage";
import { openSignedPdf } from "@com.synergy/frontend-backend-dashboard/documents/signedPdf";
import { projectRoute } from "../../../../../_company";
import { pdfFailed, pdfResponse } from "../../../../../_pdf";
import {
  FILE_GONE,
  fileMessage,
  sendStoredFile,
} from "../../../../../_submitFiles";
import { openSignatures } from "../../_signatures";

export const maxDuration = 60;

/** The signed paper; also the customer, whose signature is on it. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; signedId: string } }
) {
  const gate = await openSignatures(req, params.id, [params.signedId]);
  if ("error" in gate) return gate.error;
  try {
    const signed = await findSigned(gate.submitId, params.signedId);
    if (!signed) return fileMessage(FILE_GONE, 404);
    const pdf = await openSignedPdf(signed, req.nextUrl.origin);
    return "file" in pdf
      ? await sendStoredFile(req, {
          ctx: gate.ctx,
          submitId: gate.submitId,
          kind: "signed",
          itemId: signed._id,
          file: pdf.file,
        })
      : pdfResponse(pdf.bytes, signedFilename(signed));
  } catch (error) {
    return pdfFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "pdf" });
