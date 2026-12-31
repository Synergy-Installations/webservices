import { NextRequest } from "next/server";
import { handoverGroups } from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { pdfFilename } from "@com.synergy/frontend-backend-dashboard/documents/paperPage";
import { handoverPdf } from "@com.synergy/frontend-backend-dashboard/documents/paperPdf";
import { readHandover } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { readRecipient } from "@com.synergy/frontend-backend-dashboard/documents/projectFactStore";
import { pdfFailed, pdfResponse } from "../../../../_pdf";
import { notFound } from "../../../../_submitWrite";
import { handoverFiles, isShared, openHandover } from "../_handover";
import { projectRoute } from "../../../../_company";

export const maxDuration = 60;

/** Cover with table of contents; for the customer once it is released. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openHandover(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const folder = await readHandover(gate.submitId);
    if (!folder || (gate.role === "customer" && !isShared(folder))) {
      return notFound();
    }
    const [{ readable }, project] = await Promise.all([
      handoverFiles(gate),
      readRecipient(gate.submitId),
    ]);
    return pdfResponse(
      await handoverPdf({
        groups: handoverGroups(folder.items, readable),
        release: folder.release,
        project,
        origin: req.nextUrl.origin,
      }),
      pdfFilename("Abschlussmappe", folder.release.version)
    );
  } catch (error) {
    return pdfFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "pdf" });
