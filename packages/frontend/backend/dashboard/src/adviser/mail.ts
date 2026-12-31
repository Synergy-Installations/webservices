/**
 * The two e-mails after an Anfrage from the Berater: a confirmation for the
 * visitor and the details for the office, in the layout of the
 * PV-Konfigurator. Pure text building; sending is up to the route.
 */
import { inNameOf, type MailBrand } from "../helper/api/email/mailBrand";
import type { PvContact } from "../pvConfigurator/contact";
import {
  layout,
  type Mail,
  plainText,
  type Section,
  submitLink,
} from "../pvConfigurator/mail";
import type { AdviserRequest } from "./result";
import { adviserFormats, requestRows, type Translate } from "./summary";

interface AdviserMailInput {
  request: AdviserRequest;
  contact: PvContact;
  submitId: string;
  /** Where the dashboard is; without: the website of SYNERGIE. */
  site?: string;
  /** Another company than the operator. */
  brand?: MailBrand | null;
}

/** The title of the Anfrage in the dashboard: „Energieberater: Wärmepumpe“. */
export const adviserSubmitTitle = (
  { product }: AdviserRequest,
  t: Translate
): string => `Energieberater: ${t(`products.${product}`)}`;

/**
 * Confirmation for the visitor. Anybody can type any address into the form,
 * so nothing typed freely is repeated: no name, no address, no message.
 */
export function adviserVisitorMail(
  { request, submitId, site, brand }: Omit<AdviserMailInput, "contact">,
  t: Translate,
  locale: string
): Mail {
  const { understood, estimate } = requestRows(
    request,
    t,
    adviserFormats(locale)
  );
  const sections: Section[] = [
    { paragraphs: [t("mail.greeting"), t("mail.thanks")] },
    { title: t("result.title"), rows: estimate, note: t("result.noGuarantee") },
    { title: t("result.understood"), rows: understood },
    { paragraphs: [t("mail.account")] },
  ];
  const button = {
    label: t("mail.accountLink"),
    href: submitLink(submitId, site),
  };
  const closing = [t("mail.regards"), brand?.name ?? t("mail.team")];
  const subject = inNameOf(brand, t("mail.subject"));
  return {
    subject,
    html: layout(
      locale.startsWith("en") ? "en" : "de",
      subject,
      sections,
      button,
      closing,
      brand
    ),
    text: plainText(sections, button, closing),
  };
}

/** Everything for the office, always in German: pass the German texts. */
export function adviserOfficeMail(
  { request, contact, submitId, site, brand }: AdviserMailInput,
  t: Translate
): Mail {
  const { understood, estimate } = requestRows(
    request,
    t,
    adviserFormats("at-AT")
  );
  const sections: Section[] = [
    {
      rows: [
        { label: "Name", value: contact.name },
        { label: "E-Mail", value: contact.email },
        { label: "Telefon", value: contact.phone },
        { label: "Adresse", value: contact.address },
        { label: "Nachricht", value: contact.message },
      ].filter(({ value }) => value),
    },
    { title: "Angaben", rows: understood },
    {
      title: "Das hat die Website gezeigt",
      rows: estimate,
      note: "Erste Einschätzung aus Richtwerten, kein Angebot.",
    },
  ];
  const button = {
    label: "Anfrage im Dashboard öffnen",
    href: submitLink(submitId, site),
  };
  return {
    subject: `Neue Anfrage (${t(`products.${request.product}`)}): ${contact.name}`,
    html: layout(
      "de",
      adviserSubmitTitle(request, t),
      sections,
      button,
      [],
      brand
    ),
    text: plainText(sections, button, []),
  };
}
