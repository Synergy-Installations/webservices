/** What was signed, as a PDF with the drawn names. Server only. */
import type { StoredFile } from "../auth/submitInput";
import { companyPdf } from "../pdf/companyPdf";
import { timeLimit } from "../platform/timeLimit";
import { readStoredFile, storeSubmitFile } from "../storage/storedFiles";
import { PAPER_LIMITS } from "./papers";
import { photoType } from "./photoData";
import { noteSignedPdf } from "./signatureStore";
import type { SignedDocument, SignedPart } from "./signatures";
import { type Picture, signedBody, signedFilename } from "./signedPage";

const READ_MS = 20_000;

/**
 * Throws if the storage does not answer, so that it can be tried again. A
 * file that is no printable picture never will be one: then its name.
 */
async function readPictures(
  parts: readonly SignedPart[]
): Promise<Picture[][]> {
  const within = timeLimit(READ_MS);
  let size = 0;
  return Promise.all(
    parts.map(({ photos }) =>
      Promise.all(
        photos.map(async ({ name, filePath }) => {
          const { bytes } = await within(() => readStoredFile(filePath));
          const type = photoType(bytes);
          size += bytes.length;
          return {
            name,
            dataUri:
              type && size <= PAPER_LIMITS.photoBytes
                ? `data:${type};base64,${bytes.toString("base64")}`
                : null,
          };
        })
      )
    )
  );
}

export const signedPdf = async (
  signed: SignedDocument,
  origin: string
): Promise<Buffer> =>
  companyPdf({
    origin,
    title: signed.content.title,
    facts: signed.content.facts,
    body: signedBody(signed, await readPictures(signed.content.parts)),
  });

/**
 * The PDF, with the files of the Anfrage from the first time on, so that it
 * stays as it was. If storing fails, there are still the bytes.
 */
export async function openSignedPdf(
  signed: SignedDocument,
  origin: string
): Promise<{ file: StoredFile; bytes?: Buffer } | { bytes: Buffer }> {
  if (signed.pdf) return { file: signed.pdf };
  const bytes = await signedPdf(signed, origin);
  try {
    const file = await storeSubmitFile({
      submitId: signed.submitId,
      filename: signedFilename(signed),
      contentType: "application/pdf",
      bytes,
    });
    await noteSignedPdf(signed, file);
    return { file, bytes };
  } catch (error) {
    console.error("SIGNED_PDF_NOT_STORED", error);
    return { bytes };
  }
}

