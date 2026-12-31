/**
 * Mail about a new message in the chat of a step or in a chat group — pure,
 * no sending (see sendMessageNotification). Everything users wrote is
 * escaped in the HTML part.
 */
import { escapeHtml, MailContent } from "./invitationMail";
import {
  buildOwnMail,
  GERMAN,
  inTheirWords,
  type MailWords,
  type OwnText,
} from "./mailLayout";

/** Earlier messages in the mail are cut to this many characters. */
const EARLIER_MESSAGE_LENGTH = 500;

export interface MessageMailInput {
  /** "step": the chat of a step; "chat": a chat group of the project. */
  place: "step" | "chat";
  /** Title of the step or chat. */
  placeTitle: string;
  /** As the dashboard shows it on top of the project. */
  projectName: string;
  senderName: string;
  message: string;
  /** Earlier messages, newest first. */
  earlier: { senderName: string; createdAt: Date | string; message: string }[];
  /** Opens the chat of the step or the chat group. */
  replyUrl: string;
  /** For the admins of a step nobody else in the office takes part in. */
  toAdmins?: boolean;
}

/** "9.12.2026, 14:05", Austrian time, whatever the server's time zone. */
export function formatMailDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("de-AT", {
    timeZone: "Europe/Vienna",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shorten(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length).trimEnd()} …` : text;
}

/** Escaped text with its line breaks. */
function paragraph(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

export const buildMessageMail = (
  input: MessageMailInput,
  own?: OwnText | null
): MailContent =>
  own
    ? messageMail(input, own)
    : inTheirWords((words) => messageMail(input, null, words));

function messageMail(
  input: MessageMailInput,
  own: OwnText | null,
  { t, link }: MailWords = GERMAN
): MailContent {
  const sender = input.senderName || t("Jemand");
  const title = input.placeTitle || t("ohne Titel");
  const place =
    input.place === "step"
      ? t(`im Schritt „${title}“`)
      : t(`im Chat „${title}“`);
  const project = `„${input.projectName}“`;

  const subject = t(`Neue Nachricht ${place} (Projekt ${project})`);
  const intro = t(`${sender} hat ${place} im Projekt ${project} geschrieben:`);
  const why = input.toAdmins
    ? t(
        "Sie bekommen diese E-Mail als Admin, weil an diesem Schritt sonst niemand aus dem Büro teilnimmt."
      )
    : input.place === "step"
      ? t("Sie bekommen diese E-Mail, weil Sie an diesem Schritt teilnehmen.")
      : t("Sie bekommen diese E-Mail, weil Sie an diesem Chat teilnehmen.");
  const noReply = t(
    "Bitte antworten Sie nicht auf diese E-Mail, sondern über den Knopf."
  );
  const earlier = input.earlier.map((entry) => ({
    who: entry.senderName || t("Unbekannt"),
    when: formatMailDate(entry.createdAt),
    text: shorten(entry.message, EARLIER_MESSAGE_LENGTH),
  }));

  const before = earlier.length
    ? [
        t("Ältere Nachrichten:"),
        ...earlier.map(
          (entry) =>
            `- ${entry.who}${entry.when ? ` (${entry.when})` : ""}: ${entry.text}`
        ),
      ]
    : [];

  if (own) {
    return buildOwnMail(
      own,
      {
        "absender.name": sender,
        "projekt.name": input.projectName,
        ort: place,
        nachricht: input.message,
      },
      {
        button: { label: "Jetzt antworten", url: input.replyUrl },
        afterButton: before.length ? [before.join("\n")] : [],
        footer: `${why} ${noReply}`,
      }
    );
  }

  const answer = t("Jetzt antworten");
  const url = link(input.replyUrl);
  const text = [
    t("Hallo,"),
    "",
    intro,
    "",
    input.message,
    "",
    `${answer}: ${url}`,
    ...(before.length ? ["", ...before] : []),
    "",
    why,
    noReply,
  ].join("\n");

  const e = escapeHtml;
  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  <p style="font-size: 16px;">${e(t("Hallo,"))}</p>
  <p style="font-size: 16px;">${e(intro)}</p>
  <div style="background-color: #e6f7ff; padding: 15px; border-radius: 8px; border: 1px solid #91d5ff; font-size: 14px;">${paragraph(input.message)}</div>
  <p style="text-align: center; margin: 28px 0;">
    <a href="${e(url)}" style="display: inline-block; background-color: #1890ff; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">${e(answer)}</a>
  </p>
  ${
    earlier.length
      ? `<p style="font-size: 16px; font-weight: bold;">${e(t("Ältere Nachrichten"))}</p>
  <ul style="list-style: none; padding: 0; margin: 0;">${earlier
    .map(
      (entry) => `
    <li style="padding: 8px 0; border-bottom: 1px solid #eee; font-size: 14px;"><strong>${e(entry.who)}</strong>${entry.when ? ` <span style="font-size: 12px; color: #999;">${e(entry.when)}</span>` : ""}<br>${paragraph(entry.text)}</li>`
    )
    .join("")}
  </ul>`
      : ""
  }
  <p style="font-size: 12px; color: #999; margin-top: 24px;">${e(why)} ${e(noReply)}</p>
</div>`;

  return { subject, text, html };
}
