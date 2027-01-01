import { NextRequest } from "next/server";
import { companyRoute } from "../../../_company";
import { FILE_GONE, fileMessage, sendStoredFile } from "../../../_submitFiles";
import { atImport, type ImportParams } from "../../_imports";

/** `?index=`: an original file, as long as it is kept. */
const handleGet = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run, dbUserId) => {
    const file = run.files[Number(req.nextUrl.searchParams.get("index") ?? 0)];
    return file?.filePath
      ? sendStoredFile(req, {
          ctx: { dbUserId },
          submitId: null,
          kind: "import",
          itemId: params.importId,
          file,
          download: true,
        })
      : fileMessage(FILE_GONE, 404);
  });

export const GET = companyRoute(handleGet);
