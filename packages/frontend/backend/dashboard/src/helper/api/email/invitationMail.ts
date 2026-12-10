/**
 * Text of the invitation mails — pure, no sending (see sendDashboardMail).
 * German, short and simple, like the rest of the dashboard. Everything that
 * comes from users (names, project title) is escaped in the HTML part.
 */
import type { InvitationKind } from "../../../auth/invitations";

const RIGHT_LABELS: Record<string, string> = {
  read: "Lesen",
  write: "Schreiben",
  assignRights: "Rechte zuteilen",
};

export interface InvitationMailInput {
  kind: InvitationKind;
  /** As the dashboard shows it on top of the project. */
  projectName: string;
  /** Who invited, e.g. "Anna Berger"; empty if unknown. */
  inviterName: string;
  /** Name of the invited person; empty if unknown. */
  inviteeName: string;
  rights: string[];
  /** Main button: sign-up link ("invite") or the project ("added"). */
  actionUrl: string;
  /** The project page; for people who already have an account. */
  projectUrl: string;
}

export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "Lesen, Schreiben" */
export function rightsLabel(rights: string[]): string {
  const labels = rights.map((right) => RIGHT_LABELS[right]).filter(Boolean);
  return labels.length ? labels.join(", ") : "Lesen";
}

export function buildInvitationMail(input: InvitationMailInput): MailContent {
  const project = `„${input.projectName}“`;
  const who = input.inviterName || "Das Team von Synergie";
  const hello = input.inviteeName ? `Hallo ${input.inviteeName},` : "Hallo,";
  const rights = rightsLabel(input.rights);
  const isInvite = input.kind === "invite";

  const subject = isInvite
    ? `Einladung zum Projekt ${project}`
    : `Sie wurden zum Projekt ${project} hinzugefügt`;
  const intro = isInvite
    ? `${who} hat Sie zum Projekt ${project} eingeladen.`
    : `${who} hat Sie zum Projekt ${project} hinzugefügt.`;
  const button = isInvite ? "Einladung annehmen" : "Projekt öffnen";
  const howTo = isInvite
    ? "Mit dem Knopf legen Sie kostenlos ein Konto an. Danach sehen Sie das Projekt direkt."
    : "Melden Sie sich wie gewohnt an. Danach sehen Sie das Projekt direkt.";
  const existingAccount = isInvite
    ? "Sie haben schon ein Konto mit dieser E-Mail-Adresse? Dann melden Sie sich hier an:"
    : "";
  const footer =
    "Sie kennen das Projekt nicht? Dann ignorieren Sie diese E-Mail einfach.";

  const text = [
    hello,
    "",
    intro,
    `Ihre Rechte: ${rights}.`,
    "",
    `${button}: ${input.actionUrl}`,
    howTo,
    ...(existingAccount ? ["", existingAccount, input.projectUrl] : []),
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
  ${
    existingAccount
      ? `<p style="font-size: 14px; color: #555;">${e(existingAccount)} <a href="${e(input.projectUrl)}">${e(input.projectUrl)}</a></p>`
      : ""
  }
  <p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>
</div>`;

  return { subject, text, html };
}
