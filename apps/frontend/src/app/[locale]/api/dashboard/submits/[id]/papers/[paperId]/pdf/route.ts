import { NextRequest } from "next/server";
import { paperDefinition } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { pdfFilename } from "@com.synergy/frontend-backend-dashboard/documents/paperPage";
import { openPaperPdf } from "@com.synergy/frontend-backend-dashboard/documents/paperPdf";
import { pdfFailed, pdfResponse } from "../../../../../_pdf";
import { sendStoredFile } from "../../../../../_submitFiles";
import { openPaper } from "../../_papers";
import { projectRoute } from "../../../../../_company";

export const maxDuration = 60;

/** The paper as a PDF; Monteure only get what was released. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; paperId: string } }
) {
  const opened = await openPaper(req, params, false);
  if ("error" in opened) return opened.error;
  const { gate, paper } = opened;
  try {
    const pdf = await openPaperPdf(gate.submitId, paper, req.nextUrl.origin);
    return "file" in pdf
      ? await sendStoredFile(req, {
          ctx: gate.ctx,
          submitId: gate.submitId,
          kind: "paper",
          itemId: paper._id,
          file: pdf.file,
        })
      : pdfResponse(
          pdf.bytes,
          pdfFilename(paperDefinition(paper.kind).label, paper.release.version)
        );
  } catch (error) {
    return pdfFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "pdf" });
