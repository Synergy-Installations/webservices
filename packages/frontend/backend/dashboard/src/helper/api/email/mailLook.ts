/**
 * A mail in the look of the company: its logo on top, its colour on the
 * button. Pure; sendDashboardMail puts it on every mail. Without a look the
 * mail goes out exactly as it was written.
 */
import type { CompanyColors } from "../../../companies/look";
import { escapeHtml, type MailContent } from "./invitationMail";

export interface MailLook extends CompanyColors {
  /** Whole address of a PNG or JPG; null without. */
  logoUrl: string | null;
}

/** The colour of every button in the mails of the dashboard. */
const STANDARD_BUTTON = "background-color: #1890ff";
/** The frame every mail of the dashboard starts with; others look alike. */
const FRAME = /^\s*<div style="[^"]*">/;

export function withLook(
  content: MailContent,
  look: MailLook,
  companyName: string
): MailContent {
  const { color, accentColor, logoUrl } = look;
  const frame = FRAME.exec(content.html)?.[0];
  if (!frame || (!color && !accentColor && !logoUrl)) return content;
  const logo = logoUrl
    ? `\n  <p style="margin: 0 0 20px;"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(companyName)}" height="48" style="display: block; height: 48px; width: auto; max-width: 240px; border: 0;"></p>`
    : "";
  const opened = accentColor
    ? frame.replace(/">$/, ` border-top: 4px solid ${accentColor};">`)
    : frame;
  const rest = content.html.slice(frame.length);
  return {
    ...content,
    html:
      opened +
      logo +
      // Text of people is escaped, but may name a colour: only in a style.
      (color
        ? rest.replace(/style="[^"]*"/g, (style) =>
            style.replace(STANDARD_BUTTON, `background-color: ${color}`)
          )
        : rest),
  };
}
