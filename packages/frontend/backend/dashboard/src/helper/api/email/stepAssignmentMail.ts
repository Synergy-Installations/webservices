/**
 * Mail "Sie wurden dem Schritt … zugewiesen" — pure, no sending. Everything
 * that comes from users (names, titles) is escaped in the HTML part.
 */
import {
  CONTENT_MEMBER_RIGHTS,
  CONTENT_RIGHT_LABELS,
  contentCapabilities,
} from "../../../auth/access";
import { escapeHtml, MailContent } from "./invitationMail";
import { buildOwnMail, type OwnText } from "./mailLayout";

export interface StepAssignmentMailInput {
  stepTitle: string;
  /** As the dashboard shows it on top of the project. */
  projectName: string;
  /** Who assigned, e.g. "Anna Berger"; empty if unknown. */
  assignerName: string;
  /** Name of the assigned person; empty if unknown. */
  assigneeName: string;
  /** Rights on the step, as stored. */
  rights: string[];
  /** The step, or the registration that leads there. */
  actionUrl: string;
  /** Without an account the button leads to the registration first. */
  hasAccount: boolean;
  /** `shortName` of the company, if nobody's name is known. */
  companyName: string;
}

/** "Lesen, Schreiben, Dokumente" — old "write" entries read like the rules. */
export function stepRightsLabel(rights: readonly string[]): string {
  const capabilities = contentCapabilities(rights, "steps");
  const labels = CONTENT_MEMBER_RIGHTS.filter(
    (right) => capabilities[right]
  ).map((right) => CONTENT_RIGHT_LABELS[right]);
  return labels.length ? labels.join(", ") : "Lesen";
}

export function buildStepAssignmentMail(
  input: StepAssignmentMailInput,
  own?: OwnText | null
): MailContent {
  const step = `„${input.stepTitle || "ohne Titel"}“`;
  const project = `„${input.projectName}“`;
  const who = input.assignerName || `Das Team von ${input.companyName}`;
  const hello = input.assigneeName ? `Hallo ${input.assigneeName},` : "Hallo,";
  const rights = stepRightsLabel(input.rights);

  const subject = `Sie wurden dem Schritt ${step} zugewiesen (Projekt ${project})`;
  const intro = `${who} hat Sie dem Schritt ${step} im Projekt ${project} zugewiesen.`;
  const button = input.hasAccount ? "Schritt öffnen" : "Konto anlegen";
  const howTo = input.hasAccount
    ? "Melden Sie sich wie gewohnt an. Danach sehen Sie den Schritt direkt."
    : "Mit dem Knopf legen Sie kostenlos ein Konto an. Danach sehen Sie den Schritt direkt.";
  const footer =
    "Sie kennen das Projekt nicht? Dann ignorieren Sie diese E-Mail einfach.";

  if (own) {
    return buildOwnMail(
      own,
      {
        "empfaenger.name": input.assigneeName,
        "absender.name": who,
        "schritt.name": input.stepTitle || "ohne Titel",
        "projekt.name": input.projectName,
        rechte: rights,
      },
      {
        button: { label: button, url: input.actionUrl },
        afterButton: [howTo],
        footer,
      }
    );
  }

  const text = [
    hello,
    "",
    intro,
    `Ihre Rechte: ${rights}.`,
    "",
    `${button}: ${input.actionUrl}`,
    howTo,
    "",
    footer,
  ].join("\n");

  const e = escapeHtml;
  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  <p style="font-size: 16px;">${e(hello)}</p>
  <p style="font-size: 16px;">${e(intro)}</p>
  <p style="font-size: 14px; color: #555;">Ihre Rechte: ${e(rights)}.</p>
  <p style="text-align: center; margin: 28px 0;">
    <a href="${e(input.actionUrl)}" style="display: inline-block; background-color: #1890ff; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">${e(button)}</a>
  </p>
  <p style="font-size: 14px; color: #555;">${e(howTo)}</p>
  <p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>
</div>`;

  return { subject, text, html };
}
