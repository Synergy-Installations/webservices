/**
 * Mail to the people who decide about a new request for access to a
 * project ("Antrag auf Zugriff") — pure, no sending (see
 * sendDashboardMail). German, short and simple, like the invitation mails.
 * Everything that comes from users (names, e-mail address, note, project
 * title) is escaped in the HTML part.
 */
import { escapeHtml, MailContent } from "./invitationMail";
import { buildOwnMail, type OwnText } from "./mailLayout";

export interface AccessRequestMailInput {
  /** As the dashboard shows it on top of the project. */
  projectName: string;
  /** "Anna Berger"; empty if unknown. */
  requesterName: string;
  /** Confirmed e-mail address of the person asking. */
  requesterEmail: string;
  /** Their note; empty if none. */
  message: string;
  /** The dashboard overview, where the request is confirmed or declined. */
  reviewUrl: string;
}

export function buildAccessRequestMail(
  input: AccessRequestMailInput,
  own?: OwnText | null
): MailContent {
  const project = `„${input.projectName}“`;
  const who = input.requesterName
    ? `${input.requesterName} (${input.requesterEmail})`
    : input.requesterEmail;

  const subject = `Antrag auf Zugriff zum Projekt ${project}`;
  const intro = `${who} möchte im Projekt ${project} mitarbeiten und beantragt Zugriff.`;
  const note = input.message ? `Nachricht: „${input.message}“` : "";
  const button = "Antrag ansehen";
  const howTo =
    "Auf der Übersicht im Dashboard bestätigen Sie den Antrag oder lehnen ihn ab. Bestätigt, darf die Person im Projekt lesen und schreiben.";
  const footer =
    "Sie bekommen diese E-Mail, weil Sie in diesem Projekt Rechte zuteilen dürfen. Sie kennen die Person nicht? Dann lehnen Sie den Antrag ab.";

  if (own) {
    return buildOwnMail(
      own,
      {
        "person.name": who,
        "projekt.name": input.projectName,
        nachricht: note,
      },
      {
        button: { label: button, url: input.reviewUrl },
        afterButton: [howTo],
        footer,
      }
    );
  }

  const text = [
    "Hallo,",
    "",
    intro,
    ...(note ? ["", note] : []),
    "",
    `${button}: ${input.reviewUrl}`,
    howTo,
    "",
    footer,
  ].join("\n");

  const e = escapeHtml;
  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  <p style="font-size: 16px;">Hallo,</p>
  <p style="font-size: 16px;">${e(intro)}</p>
  ${
    note
      ? `<p style="font-size: 14px; color: #555; white-space: pre-line; border-left: 3px solid #ddd; padding-left: 12px;">${e(note)}</p>`
      : ""
  }
  <p style="text-align: center; margin: 28px 0;">
    <a href="${e(input.reviewUrl)}" style="display: inline-block; background-color: #1890ff; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">${e(button)}</a>
  </p>
  <p style="font-size: 14px; color: #555;">${e(howTo)}</p>
  <p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>
</div>`;

  return { subject, text, html };
}
