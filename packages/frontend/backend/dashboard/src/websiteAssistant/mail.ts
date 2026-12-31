/**
 * The two e-mails after an Anfrage from the assistant on the website, in the
 * layout of the PV-Konfigurator. Pure text building; sending is up to the
 * route. Not used by the chat itself.
 */
import type { PvContact } from "../pvConfigurator/contact";
import {
  layout,
  type Mail,
  plainText,
  type Section,
  submitLink,
} from "../pvConfigurator/mail";
import type { Translate } from "../pvConfigurator/summary";

/** In the dashboard. Without words of the visitor: it can end up in mails. */
export const ASSISTANT_SUBMIT_TITLE = "Anfrage über den Assistenten";

/**
 * Confirmation for the visitor. Anybody can type any address into the form,
 * so nothing typed freely is repeated: no name, no place, no concern.
 */
export function assistantVisitorMail(
  submitId: string,
  t: Translate,
  locale: string
): Mail {
  const sections: Section[] = [
    { paragraphs: [t("mail.greeting"), t("mail.thanks"), t("mail.account")] },
  ];
  const button = { label: t("mail.accountLink"), href: submitLink(submitId) };
  const closing = [t("mail.regards"), t("mail.team")];
  return {
    subject: t("mail.subject"),
    html: layout(
      locale.startsWith("en") ? "en" : "de",
      t("mail.subject"),
      sections,
      button,
      closing
    ),
    text: plainText(sections, button, closing),
  };
}

/** Everything for the office, always in German. */
export function assistantOfficeMail(
  contact: PvContact,
  submitId: string
): Mail {
  const sections: Section[] = [
    {
      rows: [
        { label: "Anliegen", value: contact.message },
        { label: "Name", value: contact.name },
        { label: "E-Mail", value: contact.email },
        { label: "Telefon", value: contact.phone },
        { label: "Ort", value: contact.address },
      ].filter(({ value }) => value),
      note: "Den Text hat der digitale Assistent vorbereitet. Der Besucher hat ihn gesehen und selbst abgeschickt.",
    },
  ];
  const button = {
    label: "Anfrage im Dashboard öffnen",
    href: submitLink(submitId),
  };
  return {
    subject: `Neue Anfrage (Assistent): ${contact.name}`,
    html: layout("de", ASSISTANT_SUBMIT_TITLE, sections, button, []),
    text: plainText(sections, button, []),
  };
}
