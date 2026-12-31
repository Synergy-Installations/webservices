import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isReadableContent } from "@com.synergy/frontend-backend-dashboard/access";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import { findMessageAudience } from "@com.synergy/frontend-backend-dashboard/sendMessageNotification";
import { MAX_MESSAGE_LENGTH } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { findCustomerId } from "../../_memberAccounts";
import { type MessagePlace, openPlaceForWrite } from "../../_messages";
import { allowed, ifAllowed, projectOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "./_cards";
import { anfrage, id } from "./_inputs";
import { readChats } from "./messages";
import { nameOf, readMembers } from "./people";

/** The place of a message, opened like in the route that stores it. */
const openPlace = async (
  { req }: ToolContext,
  submitId: string,
  place: MessagePlace
) => ({
  place,
  ...(await allowed(openPlaceForWrite(req, submitId, place))),
});

/** The named conversation or step, else the only one they may write in. */
async function placeFor(
  context: ToolContext,
  submitId: string,
  named: string | undefined
) {
  if (named) {
    const isChat = await Chat.exists({ _id: named, submitId });
    return openPlace(
      context,
      submitId,
      isChat ? { chatId: named } : { stepId: named }
    );
  }
  const chats = await readChats(context, submitId);
  const writable = (
    await Promise.all(
      chats.map(({ _id }) =>
        ifAllowed(openPlace(context, submitId, { chatId: String(_id) }))
      )
    )
  ).flatMap((opened) => (opened ? [opened] : []));
  if (writable.length === 1) return writable[0];
  throw new ToolError(
    writable.length
      ? "Es gibt mehrere Unterhaltungen. Sieh mit nachrichten_lesen nach, wer wo mitliest, und gib `unterhaltung` an."
      : "Es gibt hier keine Unterhaltung, in die diese Person schreiben darf."
  );
}

/** Names this person knows from the project, and how many others there are. */
async function mailLine(
  context: ToolContext,
  submitId: string,
  audience: Awaited<ReturnType<typeof findMessageAudience>>
): Promise<string> {
  const members = await ifAllowed(readMembers(context, submitId));
  const known = new Map(members?.map((member) => [member._id, member]));
  const names: string[] = [];
  let others = 0;
  for (const { _id } of audience?.recipients ?? []) {
    const member = known.get(String(_id));
    if (member) names.push(nameOf(member));
    else others += 1;
  }
  if (others)
    names.push(say(others === 1 ? "1 weitere Person" : `${others} weitere`));
  if (audience?.admins.length) names.push(say("das Büro"));
  return (
    names.join(", ") || say("Niemand; die Nachricht steht nur im Dashboard.")
  );
}

/**
 * Claude reads „[Telefon]“ where the person typed a number. If there is just
 * one, it comes back; else the person fills it in on the card.
 */
export function withContactData(text: string, question: string): string {
  const { phones, emails } = contactDataOf(question);
  const only = (found: string[], placeholder: string) => () =>
    found.length === 1 ? found[0] : placeholder;
  return text
    .replace(/\[Telefon\]/g, only(phones, "[Telefon]"))
    .replace(/\[E-Mail\]/g, only(emails, "[E-Mail]"));
}

export const writeMessage = proposeTool({
  name: "nachricht_schreiben",
  description:
    "Karte: eine Nachricht in eine Unterhaltung oder einen Schritt schreiben. Die Karte zeigt, wer sie bekommt und ob der Kunde mitliest; der Text lässt sich dort noch ändern. Eine Karte je Unterhaltung. Schreib den fertigen Text, mit Anrede, ohne Unterschrift.",
  input: z.object({
    anfrage,
    unterhaltung: id(
      "Kennung der Unterhaltung oder des Schritts; nötig, wenn es mehrere gibt"
    ).optional(),
    text: z.string().min(1).max(MAX_MESSAGE_LENGTH),
  }),
  status: "Schreibt einen Vorschlag …",
  async run({ anfrage: named, unterhaltung, text }, context: ToolContext) {
    const { submitId, submit, role } = await projectOf(context, named);
    const { place, content } = await placeFor(context, submitId, unterhaltung);
    const audience = await findMessageAudience(
      { submitId, ...place },
      context.ctx.dbUserId
    );
    const isInside = role === "office" || role === "crew";
    const customerId = isInside
      ? await findCustomerId(submit.emailAddress)
      : null;
    const message = withContactData(text.trim(), context.question);
    const gap = /\[(Telefon|E-Mail|IBAN|UID)\]/.exec(message)?.[0];
    return {
      title: say("Nachricht schreiben"),
      lines: cardLines(
        await projectLine(context, submitId),
        {
          label: say("stepId" in place ? "Im Schritt" : "In der Unterhaltung"),
          value: audience?.place.title?.trim() || say("Ohne Titel"),
        },
        isInside && {
          label: say("Kunde"),
          value: say(
            isReadableContent(content, {
              userId: null,
              dbUserId: customerId,
            })
              ? "Liest mit."
              : "Sieht das nicht."
          ),
        },
        {
          label: say("Bekommen eine E-Mail"),
          value: await mailLine(context, submitId, audience),
        },
        !!gap && { label: say("Bitte ergänzen"), value: say(`${gap} im Text`) },
        {
          label: say("Text"),
          value: message,
          edit: {
            field: "message",
            type: "longText",
            maxLength: MAX_MESSAGE_LENGTH,
          },
        }
      ),
      // The id keeps a card from sending the message twice.
      action:
        "stepId" in place
          ? proposalAction(
              "stepMessage",
              { submitId, stepId: place.stepId },
              { message, clientId: randomUUID() }
            )
          : proposalAction(
              "chatMessage",
              { submitId, chatId: place.chatId },
              { message, clientId: randomUUID() }
            ),
    };
  },
});
