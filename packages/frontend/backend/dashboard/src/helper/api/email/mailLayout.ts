/**
 * The common frame of a mail of the dashboard — pure, no sending (see
 * sendDashboardMail). For new mails; it looks like the existing ones. Every
 * value is escaped in the HTML part.
 */
import { escapeHtml, MailContent } from "./invitationMail";

export interface DashboardMail {
  subject: string;
  /** Name after „Hallo“; empty if unknown. */
  name?: string;
  /** Paragraphs; line breaks inside are kept. */
  paragraphs: readonly string[];
  /** A short list, e.g. „Termin“ and „12.01.2027“. */
  facts?: readonly (readonly [label: string, value: string])[];
  /** The one thing to do. */
  button?: { label: string; url: string };
  /** Small, at the end: why this mail came. */
  footer?: string;
}

const HTTP = /^https?:\/\//i;

export function buildDashboardMail({
  subject,
  name = "",
  paragraphs,
  facts = [],
  button,
  footer = "",
}: DashboardMail): MailContent {
  if (button && !HTTP.test(button.url)) {
    throw new Error("The button of a mail needs a whole address");
  }
  const hello = name.trim() ? `Hallo ${name.trim()},` : "Hallo,";
  const e = escapeHtml;
  const text = [
    hello,
    ...paragraphs.flatMap((paragraph) => ["", paragraph]),
    ...(facts.length
      ? ["", ...facts.map(([label, value]) => `${label}: ${value}`)]
      : []),
    ...(button ? ["", `${button.label}: ${button.url}`] : []),
    ...(footer ? ["", footer] : []),
  ].join("\n");

  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  <p style="font-size: 16px;">${e(hello)}</p>
  ${paragraphs
    .map(
      (paragraph) =>
        `<p style="font-size: 16px;">${e(paragraph).replace(/\r?\n/g, "<br>")}</p>`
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
  ${footer ? `<p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>` : ""}
</div>`;

  // A line break in the subject would start a new header.
  return { subject: subject.replace(/\s+/g, " ").trim(), text, html };
}
