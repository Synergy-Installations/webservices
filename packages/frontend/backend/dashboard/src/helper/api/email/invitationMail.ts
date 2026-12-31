/**
 * Text of the invitation mails — pure, no sending (see sendDashboardMail).
 * German, short and simple, like the rest of the dashboard. Everything that
 * comes from users (names, project title) is escaped in the HTML part.
 */
import type { InvitationKind } from "../../../auth/invitations";
import { escapeHtml } from "./escapeHtml";
import {
  buildOwnMail,
  GERMAN,
  inTheirWords,
  type MailWords,
  type OwnText,
} from "./mailLayout";
import { asWritten, type Translate } from "../../../language/translate";

export { escapeHtml };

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
  /** `shortName` of the company, if nobody's name is known. */
  companyName: string;
}

export interface MailContent {
  subject: string;
  text: string;
  html: string;
  /** The same mail in the words of a language, see mailLayout.ts. */
  inWords?: (words: MailWords) => MailContent;
}

/** "Lesen, Schreiben" */
export function rightsLabel(
  rights: string[],
  t: Translate = asWritten
): string {
  const labels = rights.map((right) => RIGHT_LABELS[right]).filter(Boolean);
  return labels.length
    ? labels.map((label) => t(label)).join(", ")
    : t("Lesen");
}

export const buildInvitationMail = (
  input: InvitationMailInput,
  own?: OwnText | null
): MailContent =>
  own
    ? invitationMail(input, own)
    : inTheirWords((words) => invitationMail(input, null, words));

function invitationMail(
  input: InvitationMailInput,
  own: OwnText | null,
  { t, link }: MailWords = GERMAN
): MailContent {
  const project = `„${input.projectName}“`;
  const who = input.inviterName || t(`Das Team von ${input.companyName}`);
  const hello = t(input.inviteeName ? `Hallo ${input.inviteeName},` : "Hallo,");
  const rights = rightsLabel(input.rights, t);
  const isInvite = input.kind === "invite";

  const subject = isInvite
    ? t(`Einladung zum Projekt ${project}`)
    : t(`Sie wurden zum Projekt ${project} hinzugefügt`);
  const intro = isInvite
    ? t(`${who} hat Sie zum Projekt ${project} eingeladen.`)
    : t(`${who} hat Sie zum Projekt ${project} hinzugefügt.`);
  const button = isInvite ? t("Einladung annehmen") : t("Projekt öffnen");
  const howTo = isInvite
    ? t(
        "Mit dem Knopf legen Sie kostenlos ein Konto an. Danach sehen Sie das Projekt direkt."
      )
    : t("Melden Sie sich wie gewohnt an. Danach sehen Sie das Projekt direkt.");
  const existingAccount = isInvite
    ? t(
        "Sie haben schon ein Konto mit dieser E-Mail-Adresse? Dann melden Sie sich hier an:"
      )
    : "";
  const footer = t(
    "Sie kennen das Projekt nicht? Dann ignorieren Sie diese E-Mail einfach."
  );

  if (own) {
    return buildOwnMail(
      own,
      {
        "empfaenger.name": input.inviteeName,
        "absender.name": who,
        "projekt.name": input.projectName,
        rechte: rights,
      },
      {
        button: { label: button, url: input.actionUrl },
        afterButton: [
          howTo,
          ...(existingAccount
            ? [`${existingAccount}\n${link(input.projectUrl)}`]
            : []),
        ],
        footer,
      }
    );
  }

  return {
    subject,
    ...invitationBody({
      hello,
      intro,
      detail: t(`Ihre Rechte: ${rights}.`),
      button,
      actionUrl: link(input.actionUrl),
      howTo,
      existingAccount: existingAccount
        ? { text: existingAccount, url: link(input.projectUrl) }
        : null,
      footer,
    }),
  };
}

/**
 * Invitation into a company: of its first admin by the operator, or of
 * somebody by the company itself.
 */
export function buildCompanyInvitationMail(input: {
  as: "firstAdmin" | "colleague";
  companyName: string;
  inviterName: string;
  inviteeName: string;
  /** Has a login: goes straight to the dashboard. */
  hasAccount: boolean;
  actionUrl: string;
  dashboardUrl: string;
}): MailContent {
  return inTheirWords(({ t, link }) => {
    const company = `„${input.companyName}“`;
    const texts =
      input.as === "firstAdmin"
        ? {
            subject: `Ihr Bereich für ${company} ist eingerichtet`,
            intro: `${input.inviterName || t("Das Team von Synergie")} hat für ${company} einen eigenen Bereich eingerichtet. Sie sind dort Administrator: Sie sehen alles und laden selbst weitere Personen ein.`,
            detail: "Nur Personen, die Sie einladen, sehen Ihre Daten.",
            button: "Bereich öffnen",
          }
        : {
            subject: `Einladung zu ${company}`,
            intro: `${input.inviterName || t(`Das Team von ${company}`)} hat Sie eingeladen, bei ${company} mitzuarbeiten.`,
            detail:
              "Dort sehen Sie alles, was für Ihre Arbeit freigegeben ist.",
            button: "Dashboard öffnen",
          };
    return {
      subject: t(texts.subject),
      ...invitationBody({
        hello: t(input.inviteeName ? `Hallo ${input.inviteeName},` : "Hallo,"),
        intro: t(texts.intro),
        detail: t(texts.detail),
        button: t(input.hasAccount ? texts.button : "Einladung annehmen"),
        actionUrl: link(input.actionUrl),
        howTo: input.hasAccount
          ? t("Melden Sie sich wie gewohnt an.")
          : t(
              "Mit dem Knopf legen Sie ein Konto an. Bitte nehmen Sie dafür genau diese E-Mail-Adresse."
            ),
        existingAccount: input.hasAccount
          ? null
          : {
              text: t(
                "Sie haben schon ein Konto mit dieser E-Mail-Adresse? Dann melden Sie sich hier an:"
              ),
              url: link(input.dashboardUrl),
            },
        footer: t(
          "Sie wissen nichts davon? Dann ignorieren Sie diese E-Mail einfach."
        ),
      }),
    };
  });
}

/** Both invitations look the same. */
function invitationBody(input: {
  hello: string;
  intro: string;
  detail: string;
  button: string;
  actionUrl: string;
  howTo: string;
  existingAccount: { text: string; url: string } | null;
  footer: string;
}): Pick<MailContent, "text" | "html"> {
  const { hello, intro, detail, button, howTo, existingAccount, footer } =
    input;
  const text = [
    hello,
    "",
    intro,
    detail,
    "",
    `${button}: ${input.actionUrl}`,
    howTo,
    ...(existingAccount ? ["", existingAccount.text, existingAccount.url] : []),
    "",
    footer,
  ].join("\n");

  const e = escapeHtml;
  const html = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; color: #333;">
  <p style="font-size: 16px;">${e(hello)}</p>
  <p style="font-size: 16px;">${e(intro)}</p>
  <p style="font-size: 14px; color: #555;">${e(detail)}</p>
  <p style="text-align: center; margin: 28px 0;">
    <a href="${e(input.actionUrl)}" style="display: inline-block; background-color: #1890ff; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">${e(button)}</a>
  </p>
  <p style="font-size: 14px; color: #555;">${e(howTo)}</p>
  ${
    existingAccount
      ? `<p style="font-size: 14px; color: #555;">${e(existingAccount.text)} <a href="${e(existingAccount.url)}">${e(existingAccount.url)}</a></p>`
      : ""
  }
  <p style="font-size: 12px; color: #999; margin-top: 24px;">${e(footer)}</p>
</div>`;

  return { text, html };
}
