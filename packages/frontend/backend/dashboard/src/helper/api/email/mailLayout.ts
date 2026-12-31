/**
 * The common frame of a mail of the dashboard — pure, no sending (see
 * sendDashboardMail). For new mails; it looks like the existing ones. Every
 * value is escaped in the HTML part.
 *
 * Mails are written in German. Whoever chose English gets the same mail in
 * English: subject, paragraphs, labels, button and footer are looked up here
 * as whole sentences. What people wrote goes in with `typed()`, and a value
 * that is put together from our words is built with `t`, see `MailWriter`.
 */
import {
  fillLine,
  type Formatted,
  formatText,
  type TextValues,
} from "../../../builder/textFormat";
import { escapeHtml } from "./escapeHtml";
import type { MailContent } from "./invitationMail";
import { asWritten, type Translate } from "../../../language/translate";
import { inLanguage } from "../../../language/languages";
import type { Language } from "../../../portal/personal";

export interface DashboardMail {
  /** `Formatted`: written by people, see `typed`. */
  subject: string | Formatted;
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

function withBreaks(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

/** Words of people: they go out as they are, in every language. */
export const typed = (text: string): Formatted => ({
  text,
  html: withBreaks(text),
});

/** The words of one language, and the address of a page in it. */
export interface MailWords {
  language: Language;
  t: Translate;
  link: (url: string) => string;
}

export const GERMAN: MailWords = {
  language: "de",
  t: asWritten,
  // Whoever caused the mail may be on an English page.
  link: (url) => inLanguage(url, "de"),
};

/** Or how the mail is built, if values in it need `t` or `link` as well. */
type MailWriter = (words: MailWords) => DashboardMail;

/** The German mail, and how the sender gets it in the language of a person. */
export const inTheirWords = (
  build: (words: MailWords) => MailContent
): MailContent => ({ ...build(GERMAN), inWords: build });

/** What a company wrote instead of the text of the program (builder/texts.ts). */
export interface OwnText {
  subject: string;
  body: string;
  /** For every text: name and contact of the company. */
  common?: TextValues;
}

/**
 * A mail in the words of the company. Everything else about it is the same:
 * facts, button and footer cannot be written away. It goes out as the company
 * wrote it, so that no mail is half in one language and half in another.
 */
export const buildOwnMail = (
  own: OwnText,
  values: TextValues,
  fixed: Pick<DashboardMail, "facts" | "button" | "afterButton" | "footer">
): MailContent => {
  const all = { ...own.common, ...values };
  return render(
    {
      subject: fillLine(own.subject, all),
      greets: false,
      paragraphs: formatText(own.body, all),
      ...fixed,
    },
    GERMAN
  );
};

export const buildDashboardMail = (
  mail: DashboardMail | MailWriter
): MailContent =>
  inTheirWords((words) =>
    render(typeof mail === "function" ? mail(words) : mail, words)
  );

/** For a mail in one language: that of a questionnaire, or a letter. */
export const mailAsWritten = (mail: DashboardMail): MailContent =>
  render(mail, { ...GERMAN, link: (url) => url });

const HTTP = /^https?:\/\//i;

/** A sentence, or line by line if several stand below each other. */
function translated(text: string, t: Translate): string {
  const whole = t(text);
  return whole !== text || !text.includes("\n")
    ? whole
    : text
        .split("\n")
        .map((line) => t(line))
        .join("\n");
}

function render(
  {
    subject,
    name = "",
    paragraphs,
    greets = true,
    facts: rows = [],
    button: action,
    afterButton: rest = [],
    footer: end = "",
  }: DashboardMail,
  { t, link }: MailWords
): MailContent {
  const facts = rows.map(([label, value]) => [t(label), value] as const);
  const button = action && { label: t(action.label), url: link(action.url) };
  const afterButton = rest.map((paragraph) => translated(paragraph, t));
  const footer = end && t(end);
  if (button && !HTTP.test(button.url)) {
    throw new Error("The button of a mail needs a whole address");
  }
  const hello = t(name.trim() ? `Hallo ${name.trim()},` : "Hallo,");
  const e = escapeHtml;
  const words: Formatted[] = [...(greets ? [hello] : []), ...paragraphs].map(
    (paragraph) =>
      typeof paragraph === "string"
        ? typed(translated(paragraph, t))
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
  const title = typeof subject === "string" ? t(subject) : subject.text;
  return { subject: title.replace(/\s+/g, " ").trim(), text, html };
}
