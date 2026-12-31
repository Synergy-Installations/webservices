import { z } from "zod";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  addDays,
  endOfDay,
} from "@com.synergy/frontend-backend-dashboard/montageDates";
import { canDeleteMessage } from "@com.synergy/frontend-backend-dashboard/messages/message";
import {
  placeOf,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { fileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import {
  compact,
  linkTo,
  momentLabel,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { inReadableSubmits, readablePlaces } from "../../_readableMessages";
import { namesOf } from "../../_stepView";
import { GET as chatsRoute } from "../../submits/[id]/chats/route";
import {
  ifAllowed,
  projectOf,
  readRoute,
  submitOf,
  type ToolContext,
} from "../_context";
import { anfrage, day, id } from "./_inputs";

const MAX_LOADED = 600;
const MAX_SHOWN = 60;
const MAX_CHARS = 2_000;

interface StoredMessage {
  _id: unknown;
  submitId: unknown;
  chatId?: unknown;
  stepId?: unknown;
  sentByUserId: unknown;
  message?: string;
  assets?: { name?: string; filePath?: string }[];
  createdAt: Date;
}

export const readChats = async (context: ToolContext, submitId: string) =>
  (
    await readRoute<{ chats: { _id: string; title?: string }[] }>(
      context,
      chatsRoute,
      { path: `submits/${submitId}/chats`, params: { id: submitId } }
    )
  ).chats;

/** When somebody last opened these conversations. */
async function readAtBy(dbUserId: string, places: string[]) {
  const reads = await MessageRead.find(
    { dbUserId, placeId: { $in: places } },
    "placeId readAt"
  ).lean<{ placeId: unknown; readAt: Date }[]>();
  return new Map(
    reads.map((read) => [String(read.placeId), new Date(read.readAt)])
  );
}

const titlesOf = async (ids: string[]): Promise<Map<string, string>> => {
  const found = await Promise.all(
    [Chat, Step].map((model) =>
      model
        .find({ _id: { $in: ids } }, "title")
        .lean<{ _id: unknown; title?: string }[]>()
    )
  );
  return new Map(
    found.flat().map((place) => [String(place._id), place.title ?? ""])
  );
};

const headingsOf = async (ids: string[]): Promise<Map<string, string>> =>
  new Map(
    (
      await Submit.find({ _id: { $in: ids } }, SUBMIT_HEADING_FIELDS).lean<
        (Parameters<typeof submitHeading>[0] & { _id: unknown })[]
      >()
    ).map((submit) => [String(submit._id), submitHeading(submit)])
  );

const unique = (values: unknown[]): string[] =>
  Array.from(new Set(values.map(String)));

/** A message this person may take back, for the card that does it. */
export async function ownMessage(
  context: ToolContext,
  submitId: string,
  messageId: string
): Promise<StoredMessage> {
  await projectOf(context, submitId);
  if (!(await isFeatureOn("messageDelete"))) {
    throw new ToolError("Nachrichten löschen ist gerade ausgeschaltet.");
  }
  const message = await Message.findOne(
    { _id: messageId, submitId, deletedAt: null },
    "submitId stepId chatId sentByUserId message assets createdAt deletedAt"
  ).lean<StoredMessage>();
  const readable =
    message && (await readablePlaces(context.ctx, [placeOf(message)]));
  if (!message || (readable && !readable.has(placeOf(message)))) {
    throw new ToolError("Diese Nachricht gibt es hier nicht.");
  }
  if (!canDeleteMessage(context.ctx, message)) {
    throw new ToolError("Löschen lassen sich nur eigene Nachrichten.");
  }
  return message;
}

export const readMessages = readTool({
  name: "nachrichten_lesen",
  description:
    "Nachrichten aus Unterhaltungen und Schritten, von alt nach neu. Ohne Angaben: die letzten der offenen Anfrage. Mit `alle_anfragen` aus allen Anfragen, die diese Person sieht – das Richtige für „Was ist neu?“ (dann mit `seit`) und „Was ist ungelesen?“ (`nur_ungelesen`). Lesen über dich markiert nichts als gelesen.",
  input: z.object({
    anfrage,
    alle_anfragen: z.boolean().optional(),
    unterhaltung: id(
      "Nur diese Unterhaltung oder dieser Schritt (Kennung)"
    ).optional(),
    seit: day("Nur Nachrichten ab diesem Tag").optional(),
    nur_ungelesen: z.boolean().optional(),
  }),
  status: "Liest Nachrichten …",
  async run(input, context: ToolContext) {
    const { ctx } = context;
    const everywhere = !!input.alle_anfragen && !input.anfrage;
    const submitId = everywhere ? null : submitOf(context, input.anfrage);
    if (submitId) await projectOf(context, submitId);
    if (input.nur_ungelesen && !(await isFeatureOn("unreadMessages"))) {
      throw new ToolError(
        "Was gelesen ist, wird gerade nicht festgehalten. Frag mit `seit` nach einem Tag."
      );
    }

    const since = input.seit
      ? endOfDay(addDays(input.seit, -1))
      : everywhere || input.nur_ungelesen
        ? unreadSince(new Date())
        : null;
    const loaded = await Message.find(
      {
        deletedAt: null,
        ...(since ? { createdAt: { $gte: since } } : {}),
        ...(submitId ? { submitId } : await inReadableSubmits(ctx)),
        ...(input.nur_ungelesen ? { sentByUserId: { $ne: ctx.dbUserId } } : {}),
        ...(input.unterhaltung
          ? {
              $or: [
                { stepId: input.unterhaltung },
                { chatId: input.unterhaltung },
              ],
            }
          : {}),
      },
      "submitId stepId chatId sentByUserId message assets createdAt"
    )
      .sort({ createdAt: -1 })
      .limit(MAX_LOADED)
      .lean<StoredMessage[]>();

    const readable = await readablePlaces(ctx, unique(loaded.map(placeOf)));
    const allowed = loaded.filter(
      (message) => !readable || readable.has(placeOf(message))
    );
    const readAt = input.nur_ungelesen
      ? await readAtBy(ctx.dbUserId, unique(allowed.map(placeOf)))
      : null;
    const wanted = allowed.filter(
      (message) =>
        !readAt || message.createdAt > (readAt.get(placeOf(message)) ?? 0)
    );
    const shown = wanted.slice(0, MAX_SHOWN).reverse();
    const [names, titles, headings, chats] = await Promise.all([
      namesOf(unique(shown.map(({ sentByUserId }) => sentByUserId))),
      titlesOf(unique(shown.map(placeOf))),
      headingsOf(unique(shown.map((message) => message.submitId))),
      submitId ? ifAllowed(readChats(context, submitId)) : null,
    ]);

    const places = unique(shown.map(placeOf)).map((placeId) => {
      const own = shown.filter((message) => placeOf(message) === placeId);
      const project = String(own[0].submitId);
      const isStep = !!own[0].stepId;
      return {
        anfrage: project,
        projekt: headings.get(project),
        [isStep ? "schritt" : "unterhaltung"]: placeId,
        titel: titles.get(placeId),
        link: isStep
          ? linkTo.stepChat(project, placeId)
          : linkTo.chat(project, placeId),
        nachrichten: own.map((message) => ({
          // For taking it back.
          eigene:
            String(message.sentByUserId) === ctx.dbUserId
              ? String(message._id)
              : null,
          von:
            String(message.sentByUserId) === ctx.dbUserId
              ? "diese Person selbst"
              : (names.get(String(message.sentByUserId)) ?? "Unbekannt"),
          am: momentLabel(message.createdAt),
          text: shorten(message.message ?? "", MAX_CHARS),
          dateien: message.assets?.map(({ name, filePath }) => ({
            name,
            datei:
              filePath &&
              fileKey(
                {
                  submitId: project,
                  kind: isStep ? "step-messages" : "chat",
                  itemId: placeId,
                },
                filePath
              ),
          })),
        })),
      };
    });
    return {
      data: compact({
        anzahl: wanted.length,
        hinweis: [
          !wanted.length && "Dazu gibt es keine Nachrichten.",
          wanted.length > MAX_SHOWN && `Nur die neuesten ${MAX_SHOWN}.`,
          loaded.length === MAX_LOADED && "Ältere sind nicht dabei.",
        ].filter(Boolean),
        orte: places,
        // To write to, also those without a message.
        unterhaltungen: chats?.map((chat) => ({
          unterhaltung: String(chat._id),
          titel: chat.title,
        })),
      }),
    };
  },
});
