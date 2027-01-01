import { z } from "zod";
import { fileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import {
  compact,
  linkTo,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { SUBMIT_CHOICE } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/submitChoice";
import {
  type WaitingFile,
  waitingFiles,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/uploads";
import {
  type ProposalAction,
  proposalAction,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { ProposalDraft } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  proposeTool,
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  HANDOVER_GROUP_KEYS,
  HANDOVER_GROUPS,
  type HandoverGroup,
  type HandoverGroupView,
} from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { isImageFile } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as handoverRoute } from "../../submits/[id]/handover/route";
import {
  ifAllowed,
  projectOf,
  readRoute,
  submitOf,
  type ToolContext,
} from "../_context";
import { findFile } from "../_files";
import { type FilePlace, isPhotoPlace, placesFor } from "../_places";
import { cardLines, projectLine } from "./_cards";
import { anfrage, id } from "./_inputs";

const MAX_AT_ONCE = 20;
const MAX_NAME = 200;

const KINDS: Record<FilePlace["kind"], string> = {
  folder: "Ordner",
  step: "Schritt",
  task: "Foto zur Aufgabe",
  request: "Abgeben als",
};

const uploadsOf = (context: ToolContext, submitId: string) =>
  waitingFiles({ submitId, ownerId: context.ctx.dbUserId });

const keyOf = (submitId: string, { id, filePath }: WaitingFile): string =>
  fileKey({ submitId, kind: "upload", itemId: id }, filePath);

/** Files that wait, and where they could go; also told with new files. */
export async function describeWaiting(context: ToolContext, submitId: string) {
  const [files, places] = await Promise.all([
    uploadsOf(context, submitId),
    projectOf(context, submitId).then(placesFor),
  ]);
  return compact({
    neueDateien: files.slice(0, MAX_AT_ONCE).map((file) => ({
      datei: keyOf(submitId, file),
      name: file.name,
    })),
    weitere: Math.max(files.length - MAX_AT_ONCE, 0) || undefined,
    orte: places.map(({ key, kind, title, customerSees }) => ({
      ort: key,
      art: KINDS[kind],
      titel: title,
      kundeSiehtEs: customerSees,
    })),
  });
}

/** For the question: the files that were just added, as keys to read them. */
export const waitingKeys = async (
  context: ToolContext,
  submitId: string,
  ids: readonly string[]
): Promise<string[]> =>
  (await uploadsOf(context, submitId))
    .filter(({ id }) => ids.includes(id))
    .slice(0, MAX_AT_ONCE)
    .map((file) => keyOf(submitId, file));

export const listWaiting = readTool({
  name: "neue_dateien",
  description:
    "Dateien, die diese Person dem Assistenten gegeben hat und die noch nirgends liegen, dazu alle Orte, an die sie sie legen darf. Kommen Dateien mit einer Frage, steht beides schon dabei.",
  input: z.object({ anfrage }),
  status: "Sieht nach neuen Dateien …",
  async run({ anfrage: named }, context: ToolContext) {
    return { data: await describeWaiting(context, submitOf(context, named)) };
  },
});

/**
 * Outside of an Anfrage nothing can be stored: the files wait in the browser
 * until the person has chosen one.
 */
export const chooseSubmit = readTool({
  name: "anfrage_fuer_dateien",
  description:
    "Zeigt der Person Knöpfe, mit denen sie die Anfrage für ihre wartenden Dateien wählt. Nur wenn die Anwendung sagt, dass Dateien auf eine Anfrage warten. Such die passenden zuerst mit anfragen_suchen, nach dem, was die Person schreibt und wie die Dateien heißen, und gib die besten an, die wahrscheinlichste zuerst.",
  input: z.object({
    anfragen: z.array(id("Kennung aus anfragen_suchen")).min(1).max(5),
  }),
  status: "Sucht die passende Anfrage …",
  async run({ anfragen }, context: ToolContext) {
    const options = await Promise.all(
      Array.from(new Set(anfragen)).map(async (submitId) => {
        await projectOf(context, submitId);
        const line = await projectLine({ submitId: null }, submitId);
        return { submitId, title: line?.value ?? "Anfrage" };
      })
    );
    return {
      data: "Die Knöpfe stehen unter deiner Antwort. Die Person wählt selbst; danach geht es in der Anfrage weiter.",
      cards: [{ kind: SUBMIT_CHOICE, data: { options } }],
    };
  },
});

/** „Datenblatt Speicher“ → „Datenblatt Speicher.pdf“ */
export function withExtension(name: string, original: string): string {
  const ending = /\.[a-z0-9]{1,5}$/i.exec(original)?.[0] ?? "";
  // A slash would look like a folder.
  const clean = name.trim().replace(/[\\/]+/g, "-");
  const has = clean.toLowerCase().endsWith(ending.toLowerCase());
  return has ? clean : `${clean.slice(0, MAX_NAME - ending.length)}${ending}`;
}

/** The call that puts the file there. */
function placing(
  submitId: string,
  place: FilePlace,
  { name, filePath, size, type }: Omit<WaitingFile, "id">
): ProposalAction {
  const file = { name, filePath, size, type, status: "uploaded" };
  switch (place.kind) {
    case "folder":
      return proposalAction(
        "folderFile",
        { submitId, vaultId: place.vaultId },
        { asset: file }
      );
    case "step":
      return proposalAction(
        "stepFiles",
        { submitId, stepId: place.stepId },
        { addAssets: [file] }
      );
    case "task":
      return proposalAction(
        "taskChange",
        { submitId, stepId: place.stepId, taskId: place.taskId },
        { photo: file }
      );
    case "request":
      return proposalAction(
        "requestAnswer",
        { submitId, requestId: place.requestId },
        { add: file }
      );
  }
}

const labelOf = ({ kind, title, customerSees }: FilePlace): string =>
  [
    `${say(KINDS[kind])}: ${title}`,
    customerSees && say("(Kunde sieht es)"),
    customerSees === false && kind !== "request" && say("(nur intern)"),
  ]
    .filter(Boolean)
    .join(" ");

const sortCard = (
  submitId: string,
  file: WaitingFile,
  name: string,
  target: FilePlace,
  places: readonly FilePlace[]
): Pick<ProposalDraft, "lines" | "action"> => {
  const named = { ...file, name };
  const nameLine = {
    label: say("Name"),
    value: name,
    edit: {
      field: "asset.name",
      type: "text" as const,
      maxLength: MAX_NAME,
      orField: ["addAssets.0.name", "photo.name", "add.name"],
    },
  };
  return {
    lines: cardLines(
      name !== file.name && { label: say("Datei"), value: file.name },
      nameLine,
      {
        label: say("Ablegen in"),
        value: target.key,
        edit: {
          field: "place",
          type: "choice",
          options: places
            .filter((place) => !isPhotoPlace(place) || isImageFile(file))
            .map((place) => ({
              value: place.key,
              label: labelOf(place),
              action: placing(submitId, place, named),
            })),
        },
      }
    ),
    action: placing(submitId, target, named),
  };
};

/** Files for the Abschlussmappe, added to what lies in it already. */
async function handoverCard(
  context: ToolContext,
  submitId: string,
  added: readonly { name: string; filePath: string; group: HandoverGroup }[],
  isAfterSorting: boolean
): Promise<ProposalDraft> {
  const folder = await ifAllowed(
    readRoute<{
      isShared: boolean;
      groups: HandoverGroupView[];
      mayManage?: boolean;
      revision?: number;
    }>(context, handoverRoute, {
      path: `submits/${submitId}/handover`,
      params: { id: submitId },
    })
  );
  if (!folder?.mayManage) {
    throw new ToolError("Die Abschlussmappe kann diese Person nicht ändern.");
  }
  if (folder.isShared) {
    throw new ToolError(
      `Die Abschlussmappe ist für den Kunden freigegeben. Zuerst auf der Seite ${linkTo.submit(submitId, "unterlagen")} die Freigabe zurücknehmen.`
    );
  }
  const before = folder.groups.flatMap(({ key, files }) =>
    files.map(({ filePath }) => ({ filePath, group: key }))
  );
  const isNew = ({ filePath }: { filePath: string }) =>
    !added.some((file) => file.filePath === filePath);
  return {
    title: say("In die Abschlussmappe legen"),
    lines: cardLines(
      await projectLine(context, submitId),
      HANDOVER_GROUP_KEYS.map((group) => ({
        label: say(HANDOVER_GROUPS[group]),
        value: added
          .filter((file) => file.group === group)
          .map(({ name }) => name)
          .join("\n"),
      })),
      {
        label: say("Hinweis"),
        value: [
          isAfterSorting && say("Zuerst die Karten der Dateien ausführen."),
          say("Der Kunde sieht die Mappe erst nach der Freigabe."),
        ]
          .filter(Boolean)
          .join(" "),
      }
    ),
    action: proposalAction(
      "handoverFiles",
      { submitId },
      {
        revision: folder.revision ?? 0,
        items: [
          ...before.filter(isNew),
          ...added.map(({ filePath, group }) => ({ filePath, group })),
        ],
      }
    ),
  };
}

export const sortFiles = proposeTool({
  name: "dateien_einsortieren",
  description: [
    "Karten: neue Dateien ablegen, eine Karte je Datei. Gib alle Dateien in einem Aufruf an. Ort und Name lassen sich auf der Karte noch ändern.",
    "- Sieh dir den Inhalt an und wähl den Ort, an dem jemand die Datei suchen würde. Internes, etwa Einkaufspreise und Rechnungen von Lieferanten, kommt nie an einen Ort, den der Kunde sieht.",
    "- Was angefordert ist (`anforderung:…`), geht vor: Zeigt die Datei genau das, gib sie dort ab. Ist etwas unscharf oder nicht zu sehen, sag es freundlich dazu; abgeben darf die Person trotzdem.",
    "- `name`: kurz und verständlich, was darauf zu sehen ist, zum Beispiel „Zählerkasten vor dem Umbau“. Steht auf mehreren dasselbe, unterscheide sie. Ohne `name` bleibt der alte.",
    "- `abschlussmappe`: nur für Dateien, die der Kunde am Ende bekommen soll, und nur wenn die Person das will. Das geht auch mit Dateien, die schon in der Anfrage liegen; dann ohne `ort`.",
  ].join("\n"),
  input: z.object({
    anfrage,
    dateien: z
      .array(
        z.object({
          datei: z.string().max(120).describe("Kennung der Datei"),
          ort: z
            .string()
            .max(120)
            .optional()
            .describe(
              "Kennung aus `orte`: ordner:…, schritt:…, aufgabe:… oder anforderung:…"
            ),
          name: z.string().max(MAX_NAME).optional(),
          abschlussmappe: z
            .enum(HANDOVER_GROUP_KEYS as [HandoverGroup, ...HandoverGroup[]])
            .optional()
            .describe(
              HANDOVER_GROUP_KEYS.map(
                (key) => `${key} = ${HANDOVER_GROUPS[key]}`
              ).join(", ")
            ),
        })
      )
      .min(1)
      .max(MAX_AT_ONCE),
  }),
  status: "Sortiert die Dateien …",
  async run({ anfrage: named, dateien }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const [waiting, places, about] = await Promise.all([
      uploadsOf(context, submitId),
      projectOf(context, submitId).then(placesFor),
      projectLine(context, submitId),
    ]);
    const cards: ProposalDraft[] = [];
    const forHandover: Parameters<typeof handoverCard>[2][number][] = [];
    const seen = new Set<string>();
    for (const wanted of dateien) {
      if (seen.has(wanted.datei)) continue;
      seen.add(wanted.datei);
      const file = waiting.find(
        (entry) => keyOf(submitId, entry) === wanted.datei
      );
      if (!file) {
        const known = await findFile(context, wanted.datei);
        if (!known || known.submitId !== submitId) {
          throw new ToolError(
            "Eine dieser Dateien gibt es hier nicht. Sieh mit neue_dateien nach."
          );
        }
        if (!wanted.abschlussmappe) {
          throw new ToolError(
            `„${known.name}“ liegt schon in der Anfrage. Verschieben geht nur auf der Seite.`
          );
        }
        forHandover.push({ ...known, group: wanted.abschlussmappe });
        continue;
      }
      const target = places.find(({ key }) => key === wanted.ort);
      if (!target || (isPhotoPlace(target) && !isImageFile(file))) {
        throw new ToolError(
          `Für „${file.name}“ passt dieser Ort nicht. Nimm einen aus \`orte\`.`
        );
      }
      const name = withExtension(wanted.name || file.name, file.name);
      cards.push({
        title:
          target.kind === "request"
            ? say(`Als „${target.title}“ abgeben`)
            : say("Datei ablegen"),
        ...sortCard(submitId, file, name, target, places),
      });
      const card = cards[cards.length - 1];
      card.lines = cardLines(about, card.lines);
      if (wanted.abschlussmappe) {
        forHandover.push({
          name,
          filePath: file.filePath,
          group: wanted.abschlussmappe,
        });
      }
    }
    return forHandover.length
      ? [
          ...cards,
          await handoverCard(context, submitId, forHandover, cards.length > 0),
        ]
      : cards;
  },
});
