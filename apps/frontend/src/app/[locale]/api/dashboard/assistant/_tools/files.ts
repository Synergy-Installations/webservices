import { z } from "zod";
import { fileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import {
  compact,
  linkTo,
  momentLabel,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { filesForUser } from "../../_projectFiles";
import { GET as vaultsRoute } from "../../submits/[id]/vaults/route";
import { projectOf, readRoute, submitOf, type ToolContext } from "../_context";
import { readableFile } from "../_files";
import { anfrage } from "./_inputs";

const MAX_FILES = 150;

export const readFolders = async (context: ToolContext, submitId: string) =>
  (
    await readRoute<{ vaults: { _id: string; title?: string }[] }>(
      context,
      vaultsRoute,
      { path: `submits/${submitId}/vaults`, params: { id: submitId } }
    )
  ).vaults;

export const listFiles = readTool({
  name: "dokumente_auflisten",
  description:
    "Alle Dateien einer Anfrage, die diese Person öffnen darf: aus Ordnern, Schritten, dem Fragebogen, Aufgaben und Unterlagen, dazu die Ordner. Dateien aus Nachrichten stehen bei nachrichten_lesen. Um in eine hineinzusehen, nimm datei_lesen.",
  input: z.object({ anfrage }),
  status: "Liest die Dokumente …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const [files, folders] = await Promise.all([
      projectOf(context, submitId).then(filesForUser),
      readFolders(context, submitId),
    ]);
    return {
      data: compact({
        anfrage: submitId,
        anzahl: files.length,
        dateien: files.slice(0, MAX_FILES).map((file) => ({
          datei: fileKey(
            { submitId, kind: file.kind, itemId: file.itemId },
            file.filePath
          ),
          name: file.name,
          liegtIn: file.source,
          am: momentLabel(file.createdAt),
        })),
        hinweis: files.length > MAX_FILES ? `Nur die ersten ${MAX_FILES}.` : "",
        ordner: folders.map((folder) => ({
          ordner: String(folder._id),
          titel: folder.title,
          link: linkTo.folder(submitId, String(folder._id)),
        })),
        link: linkTo.submit(submitId, "vaults"),
      }),
    };
  },
});

export const readFiles = readTool({
  name: "datei_lesen",
  description:
    "Öffnet PDFs, Bilder und Listen (Excel, CSV, Word), damit du sie ansehen kannst: Pläne, Fotos, Datenblätter, Zusagen. Von Listen bekommst du nur den Anfang, und Excel, CSV und Word nur, wenn „Daten importieren“ eingeschaltet ist. Die Kennungen kommen aus dokumente_auflisten, schritte_lesen, nachrichten_lesen oder aus der Frage. Höchstens fünf auf einmal. Videos gehen nicht.",
  input: z.object({
    dateien: z.array(z.string().max(120)).min(1).max(5),
  }),
  status: "Öffnet Dateien …",
  async run({ dateien }, context: ToolContext) {
    const answers = await Promise.all(
      dateien.map((key) => readableFile(context, key))
    );
    const files = answers.flatMap((answer) =>
      "file" in answer ? [answer.file] : []
    );
    const problems = answers.flatMap((answer) =>
      "problem" in answer ? [`${answer.name}: ${answer.problem}`] : []
    );
    if (!files.length) throw new ToolError(problems.join("\n"));
    return {
      data: compact({
        geoeffnet: files.map(({ name }) => name),
        nichtGeoeffnet: problems,
      }),
      files,
    };
  },
});
