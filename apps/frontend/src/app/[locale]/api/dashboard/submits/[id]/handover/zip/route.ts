import { NextRequest } from "next/server";
import { handoverGroups } from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { pdfFilename } from "@com.synergy/frontend-backend-dashboard/documents/paperPage";
import { handoverPdf } from "@com.synergy/frontend-backend-dashboard/documents/paperPdf";
import { readHandover } from "@com.synergy/frontend-backend-dashboard/documents/paperStore";
import { readRecipient } from "@com.synergy/frontend-backend-dashboard/documents/projectFactStore";
import { fetchStoredFile } from "@com.synergy/frontend-backend-dashboard/storage/storedFiles";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import {
  zipNames,
  zipStream,
} from "@com.synergy/frontend-backend-dashboard/storage/zip";
import { projectRoute } from "../../../../_company";
import { logAccess } from "../../../../_submitFiles";
import { failed, notFound } from "../../../../_submitWrite";
import { handoverFiles, isShared, openHandover } from "../_handover";

export const maxDuration = 60;

/**
 * The whole Abschlussmappe as one ZIP: the cover and one folder for each
 * group. The same files the user sees in the list, no others.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openHandover(req, params.id);
  if ("error" in gate) return gate.error;
  const { submitId, ctx } = gate;
  try {
    const folder = await readHandover(submitId);
    if (!folder || (gate.role === "customer" && !isShared(folder))) {
      return notFound();
    }
    const [{ readable }, project] = await Promise.all([
      handoverFiles(gate),
      readRecipient(submitId),
    ]);
    const groups = handoverGroups(folder.items, readable);
    const files = groups.flatMap(({ label, files: own }) =>
      own.map((file) => ({ ...file, folder: label }))
    );
    if (!files.length) return notFound();
    const names = zipNames(files);
    const { version } = folder.release;
    const stream = zipStream(
      [
        {
          name: pdfFilename("Inhalt", version),
          open: () =>
            handoverPdf({
              groups,
              release: folder.release,
              project,
              origin: req.nextUrl.origin,
            }),
        },
        ...files.map((file, index) => ({
          name: names[index],
          open: async () => {
            const stored = await fetchStoredFile(file.filePath, {
              signal: req.signal,
            });
            if (!stored.ok || !stored.body) {
              throw new Error(`Storage answered ${stored.status}`);
            }
            await logAccess({
              submitId,
              dbUserId: ctx.dbUserId,
              kind: "handover",
              itemId: null,
              filePath: file.filePath,
              fileName: file.name.slice(0, 500),
              action: "download",
            });
            return stored.body;
          },
        })),
      ],
      (missing) => ({
        name: "Es fehlt etwas.txt",
        text: `Diese Dateien ließen sich gerade nicht laden. Bitte später noch einmal herunterladen:\r\n\r\n${missing.join("\r\n")}\r\n`,
      })
    );
    return new Response(stream, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(
          pdfFilename("Abschlussmappe", version).replace(/\.pdf$/, ".zip"),
          "attachment"
        ),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "export" });
