import type { NextRequest } from "next/server";
import { runChat } from "@com.synergy/frontend-backend-dashboard/assistant/chatRun";
import { officeMayRead } from "@com.synergy/frontend-backend-dashboard/assistant/officeReads";
import { putAside } from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import {
  placeOf,
  situationOf,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import {
  type AssistantFile,
  FILE_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/assistant/files";
import { eventStream } from "@com.synergy/frontend-backend-dashboard/assistant/stream";
import {
  currentLanguage,
  say,
} from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json } from "../_auth";
import { badRequest, failed, readJsonBody } from "../_submitWrite";
import { takesTourQuestion } from "../_tour";
import { assistantFor } from "./_assistant";
import type { ToolContext } from "./_context";
import { currentConversation } from "./_current";
import { readableFile, toolContext } from "./_files";
import { aboutCompany, identify, namesFor, openAssistant } from "./_open";
import { describeWaiting, waitingKeys } from "./_tools/sortFiles";
import { assistantRoute } from "../_company";

export const maxDuration = 60;

/** „Neues Gespräch“: the old one goes to „Frühere Gespräche“. */
async function handleDelete(req: NextRequest) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  try {
    await putAside(gate.place);
    return json({ success: true, data: null });
  } catch (error) {
    return failed(error);
  }
}

/** A question, or null to go on with the last one. Answers with events. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || !("question" in body)) return badRequest();
  const { question } = body;
  const isApp = body.isApp === true;
  if (question !== null && !(isObject(question) && readText(question.text))) {
    return badRequest();
  }

  const asked = question as Record<string, unknown> | null;
  const text = readText(asked?.text);
  const { submitId } = gate.place;
  if (asked?.tour === true && !(await takesTourQuestion(gate.ctx))) {
    return json({ success: false, error: "TOUR_LIMIT" }, 429);
  }
  const context = toolContext(gate, {
    req,
    locale: params.locale,
    text,
    isApp,
  });
  return eventStream(async (emit) => {
    const [names, added, background, noticed] = await Promise.all([
      asked ? namesFor(gate) : "",
      asked ? addedFiles(context, asked) : NO_FILES,
      asked ? aboutCompany(gate) : "",
      // Only what was asked below the notice, and only while it is on.
      asked?.officeNotice === true && officeMayRead(submitId),
    ]);
    await runChat({
      place: gate.place,
      question: asked && {
        text,
        files: added.files,
        situation: [
          // The address may only say which page of this Anfrage it is.
          ...situationOf({ ...placeOf(asked.page), submitId }),
          `Sprache der Seite: ${currentLanguage() === "en" ? "Englisch" : "Deutsch"}.`,
          ...(isApp ? [IN_APP] : []),
          ...added.situation,
        ],
        background,
        noticed,
        material: [names, added.material].filter(Boolean).join("\n\n"),
      },
      assistant: assistantFor({
        role: gate.role,
        isOperator: isOperatorAdmin(gate.ctx),
        isApp,
      }),
      context,
      loadFile: context.loadFile,
      emit: (event) =>
        emit(
          event.type === "status" ? { ...event, text: say(event.text) } : event
        ),
    });
  });
}

/** The shops of Apple and Google allow neither prices nor a hint to them. */
const IN_APP =
  "Die Person ist in der App. Sprich dort nicht über Pakete, ihre Preise und das Kaufen und verweise auch nicht darauf.";

interface AddedFiles {
  files: AssistantFile[];
  situation: string[];
  material: string;
}
const NO_FILES: AddedFiles = { files: [], situation: [], material: "" };

/**
 * Files that come with a question. In an Anfrage they are uploaded already:
 * `files` holds their ids. Elsewhere Claude only gets their names (`waiting`)
 * and helps to find the Anfrage.
 */
async function addedFiles(
  context: ToolContext,
  { files, waiting, importId }: Record<string, unknown>
): Promise<AddedFiles> {
  const { submitId } = context;
  if (!submitId && isDocumentId(importId)) {
    return {
      ...NO_FILES,
      // Only a name: the routes of the import ask whether it is theirs.
      situation: [
        `Die Person hat gerade Listen hochgeladen, als Import ${importId}. Öffne den Bereich import, lies mit importe_lesen was erkannt wurde und die Vorschau, und leg dann import_ausfuehren vor oder frag nach.`,
      ],
    };
  }
  if (!submitId) {
    const names = texts(waiting).map((name) => `- ${name.slice(0, 200)}`);
    return names.length
      ? {
          files: [],
          situation: [
            `Es warten ${names.length} Dateien darauf, einer Anfrage zugeordnet zu werden. Ihren Inhalt siehst du erst dort. Finde die passende Anfrage und biete sie mit anfrage_fuer_dateien an.`,
            ...((await isFeatureOn("dataImport"))
              ? [
                  "Sollen daraus mehrere Kunden, Projekte, Artikel, Termine, Aufgaben oder offene Rechnungen werden, nimm stattdessen liste_hochladen aus dem Bereich import.",
                ]
              : []),
          ],
          material: `Namen der wartenden Dateien:\n${names.join("\n")}`,
        }
      : NO_FILES;
  }
  const ids = texts(files);
  if (!ids.length) return NO_FILES;
  const keys = await waitingKeys(context, submitId, ids);
  if (!keys.length) return NO_FILES;
  const [waitingHere, answers] = await Promise.all([
    describeWaiting(context, submitId),
    Promise.all(keys.map((key) => readableFile(context, key))),
  ]);
  const readable = answers.flatMap((answer) =>
    "file" in answer ? [answer.file] : []
  );
  const problems = answers.flatMap((answer) =>
    "problem" in answer ? [`- ${answer.name}: ${answer.problem}`] : []
  );
  return {
    files: readable,
    situation: [
      "Die Person hat neue Dateien dazugelegt. Sie liegen noch nirgends. Sagt sie nichts anderes, schlag mit dateien_einsortieren für jede einen Ort und einen Namen vor.",
    ],
    material: [
      `Neue Dateien und mögliche Orte:\n${JSON.stringify(waitingHere)}`,
      // A picture itself has no name.
      readable.length &&
        `Beigelegt, in dieser Reihenfolge:\n${readable
          .map(({ id, name }, index) => `${index + 1}. ${id} (${name})`)
          .join("\n")}`,
      problems.length &&
        `Nur nach dem Namen einzuordnen:\n${problems.join("\n")}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

const texts = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [])
    .slice(0, FILE_LIMITS.count)
    .filter((entry): entry is string => typeof entry === "string");

export const GET = assistantRoute(currentConversation);
export const DELETE = assistantRoute(handleDelete);
export const POST = assistantRoute(handlePost);
