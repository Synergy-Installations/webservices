/** Mails around an offer — pure, no sending. */
import type { MailContent } from "../helper/api/email/invitationMail";
import { buildDashboardMail } from "../helper/api/email/mailLayout";
import { formatDay } from "../platform/inputs";
import type { CustomerOffer } from "./customerView";
import type { OfferAnswer } from "./offer";
import { kindNote } from "./offerPdf";

/** To the customer. No amounts: they are in the dashboard, after the login. */
export function buildOfferMail({
  offer,
  url,
  hasAccount,
  companyName,
}: {
  offer: CustomerOffer;
  url: string;
  hasAccount: boolean;
  /** Whose offer it is. */
  companyName: string;
}): MailContent {
  const isEstimate = offer.kind === "estimate";
  return buildDashboardMail({
    subject: `Ihr ${isEstimate ? "Richtwert" : "Angebot"} ${offer.number ?? ""} von ${companyName}`,
    paragraphs: [
      offer.version > 1
        ? `Ihr Angebot ist geändert. Es gilt jetzt Fassung ${offer.version}, die Fassung davor gilt nicht mehr.`
        : isEstimate
          ? "Ihr Richtwert ist fertig. Sie können ihn jederzeit ansehen und als PDF speichern."
          : "Ihr Angebot ist fertig. Sie können es jederzeit ansehen und als PDF speichern.",
      ...(kindNote(offer) ? [kindNote(offer)] : []),
      ...(hasAccount
        ? []
        : [
            "Melden Sie sich beim ersten Mal bitte mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt.",
          ]),
    ],
    facts: [
      ["Nummer", offer.number ?? ""],
      ["Worum es geht", offer.title],
      ["Gültig bis", formatDay(offer.validUntil)],
    ],
    button: { label: "Angebot ansehen", url },
    footer: "Fragen? Antworten Sie einfach auf diese E-Mail.",
  });
}

/** To the office: a customer answered in the dashboard. */
export function buildOfferAnswerMail({
  number,
  answer,
  project,
  url,
}: {
  number: string | null;
  answer: OfferAnswer;
  /** „Titel – Name“ */
  project: string;
  url: string;
}): MailContent {
  const word = answer.accepted ? "angenommen" : "abgelehnt";
  return buildDashboardMail({
    subject: `Angebot ${number ?? ""} ${word}: ${project}`,
    paragraphs: [
      `Das Angebot ${number ?? ""}, Fassung ${answer.version}, wurde im Dashboard ${word}.`,
      ...(answer.accepted
        ? ["Nächster Schritt: weiter zu „Auftragsannahme“."]
        : []),
    ],
    facts: [
      ["Projekt", project],
      ["Name", answer.name],
      ...(answer.reason ? [["Grund", answer.reason] as const] : []),
    ],
    button: { label: "Angebot öffnen", url },
  });
}
