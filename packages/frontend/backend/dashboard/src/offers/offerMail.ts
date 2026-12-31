/** Mails around an offer — pure, no sending. */
import type { MailContent } from "../helper/api/email/invitationMail";
import {
  buildDashboardMail,
  buildOwnMail,
  type OwnText,
} from "../helper/api/email/mailLayout";
import { formatDay } from "../platform/inputs";
import type { CustomerOffer } from "./customerView";
import type { OfferAnswer } from "./offer";
import { kindNote } from "./offerPdf";

/** To the customer. No amounts: they are in the dashboard, after the login. */
export function buildOfferMail(
  {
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
  },
  own?: OwnText | null
): MailContent {
  const isEstimate = offer.kind === "estimate";
  const kind = isEstimate ? "Richtwert" : "Angebot";
  const state =
    offer.version > 1
      ? `Ihr Angebot ist geändert. Es gilt jetzt Fassung ${offer.version}, die Fassung davor gilt nicht mehr.`
      : isEstimate
        ? "Ihr Richtwert ist fertig. Sie können ihn jederzeit ansehen und als PDF speichern."
        : "Ihr Angebot ist fertig. Sie können es jederzeit ansehen und als PDF speichern.";
  // Said in any case: what an estimate is, and how to log in.
  const notes = [
    ...(kindNote(offer) ? [kindNote(offer)] : []),
    ...(hasAccount
      ? []
      : [
          "Melden Sie sich beim ersten Mal bitte mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt.",
        ]),
  ];
  const fixed = {
    facts: [
      ["Nummer", offer.number ?? ""],
      ["Worum es geht", offer.title],
      ["Gültig bis", formatDay(offer.validUntil)],
    ] as const,
    button: { label: "Angebot ansehen", url },
    footer: "Fragen? Antworten Sie einfach auf diese E-Mail.",
  };
  if (own) {
    return buildOwnMail(
      {
        ...own,
        body: [own.body, "{{angebot.hinweise}}"].join("\n\n"),
      },
      {
        "angebot.art": kind,
        "angebot.nummer": offer.number,
        "angebot.titel": offer.title,
        "angebot.gueltig": formatDay(offer.validUntil),
        "angebot.stand": state,
        "angebot.hinweise": notes.join("\n\n"),
      },
      fixed
    );
  }
  const number = offer.number ?? "";
  return buildDashboardMail({
    subject: isEstimate
      ? `Ihr Richtwert ${number} von ${companyName}`
      : `Ihr Angebot ${number} von ${companyName}`,
    paragraphs: [state, ...notes],
    ...fixed,
  });
}

/** To the office: a customer answered in the dashboard. */
export function buildOfferAnswerMail(
  {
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
  },
  own?: OwnText | null
): MailContent {
  const word = answer.accepted ? "angenommen" : "abgelehnt";
  const offerNumber = number ?? "";
  const next = answer.accepted
    ? "Nächster Schritt: weiter zu „Auftragsannahme“."
    : "";
  const fixed = {
    facts: [
      ["Projekt", project] as const,
      ["Name", answer.name] as const,
      ...(answer.reason ? [["Grund", answer.reason] as const] : []),
    ],
    button: { label: "Angebot öffnen", url },
  };
  if (own) {
    return buildOwnMail(
      own,
      {
        "angebot.nummer": number,
        "angebot.fassung": String(answer.version),
        "projekt.name": project,
        "kunde.name": answer.name,
        antwort: word,
        weiter: next,
      },
      fixed
    );
  }
  return buildDashboardMail({
    subject: answer.accepted
      ? `Angebot ${offerNumber} angenommen: ${project}`
      : `Angebot ${offerNumber} abgelehnt: ${project}`,
    paragraphs: [
      answer.accepted
        ? `Das Angebot ${offerNumber}, Fassung ${answer.version}, wurde im Dashboard angenommen.`
        : `Das Angebot ${offerNumber}, Fassung ${answer.version}, wurde im Dashboard abgelehnt.`,
      ...(next ? [next] : []),
    ],
    ...fixed,
  });
}
