/**
 * The common frame of a mail of the dashboard — pure, no sending (see
 * sendDashboardMail). For new mails; it looks like the existing ones. Every
 * value is escaped in the HTML part.
 */
import {
  fillLine,
  type Formatted,
  formatText,
  type TextValues,
} from "../../../builder/textFormat";
import { escapeHtml } from "./escapeHtml";
import type { MailContent } from "./invitationMail";

export interface DashboardMail {
  subject: string;
  /** Name after „Hallo“; empty if unknown. */
  name?: string;
  /** Paragraphs; line breaks inside are kept. */
  paragraphs: readonly (string | Formatted)[];
  /** False: the paragraphs begin with it. */
  greets?: boolean;
  /** A short list, e.g. „Termin“ and „12.01.2027“. */
  facts?: readonly (readonly [label: string, value: string])[];
  /** The one thing to do. */
  button?: { label: string; url: string };
  /** Below the button: how it goes on, earlier messages. */
  afterButton?: readonly string[];
  /** Small, at the end: why this mail came. */
  footer?: string;
}

/** What a company wrote instead of the text of the program (builder/texts.ts). */
export interface OwnText {
  subject: string;
  body: string;
  /** For every text: name and contact of the company. */
  common?: TextValues;
}

/**
 * A mail in the words of the company. Everything else about it is the same:
 * facts, button and footer cannot be written away.
 */
export const buildOwnMail = (
  own: OwnText,
  values: TextValues,
  fixed: Pick<DashboardMail, "facts" | "button" | "afterButton" | "footer">
): MailContent => {
  const all = { ...own.common, ...values };
  return buildDashboardMail({
    subject: fillLine(own.subject, all),
    greets: false,
    paragraphs: formatText(own.body, all),
    ...fixed,
  });
};

const HTTP = /^https?:\/\//i;
const withBreaks = (text: string) => escapeHtml(text).replace(/\r?\n/g, "<br>");

export function buildDashboardMail({
  subject,
  name = "",
  paragraphs,
  greets = true,
  facts = [],
  button,
  afterButton = [],
  footer = "",
}: DashboardMail): MailContent {
  if (button && !HTTP.test(button.url)) {
    throw new Error("The button of a mail needs a whole address");
  }
  const hello = name.trim() ? `Hallo ${name.trim()},` : "Hallo,";
  const e = escapeHtml;
  const words: Formatted[] = [...(greets ? [hello] : []), ...paragraphs].map(
    (paragraph) =>
      typeof paragraph === "string"
        ? { text: paragraph, html: withBreaks(paragraph) }
        : paragraph
  );
  const text = [
    ...words.flatMap((paragraph, index) =>
      index ? ["", paragraph.text] : [paragraph.text]
    ),
    ...(facts.length
      ? ["", ...facts.map(([label, value]) => `${label}: ${value}`)]
      : []),
    ...(button ? ["", `${button.label}: ${button.url}`] : []),
    ...afterButton.flatMap((paragraph) => ["", paragraph]),
    ...(footer ? ["", footer] : []),
  ].join("\n");

  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  ${words
    .map(({ html: content }) =>
      content.startsWith("<ul>")
        ? `<div style="font-size: 16px;">${content}</div>`
        : `<p style="font-size: 16px;">${content}</p>`
    )
    .join("\n  ")}
  ${
    facts.length
      ? `<table style="font-size: 14px; border-collapse: collapse;">${facts
          .map(
            ([label, value]) =>
              `<tr><td style="padding: 4px 16px 4px 0; color: #555;">${e(label)}</td><td style="padding: 4px 0;">${e(value)}</td></tr>`
          )
          .join("")}</table>`
      : ""
  }
  ${
    button
      ? `<p style="text-align: center; margin: 28px 0;">
    <a href="${e(button.url)}" style="display: inline-block; background-color: #1890ff; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">${e(button.label)}</a>
  </p>`
      : ""
  }
  ${afterButton
    .map(
      (paragraph) =>
        `<p style="font-size: 14px; color: #555;">${withBreaks(paragraph)}</p>`
    )
    .join("\n  ")}
  ${footer ? `<p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>` : ""}
</div>`;

  // A line break in the subject would start a new header.
  return { subject: subject.replace(/\s+/g, " ").trim(), text, html };
}
