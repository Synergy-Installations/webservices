/**
 * What the operator writes to a company about its subscription. Pure; sent
 * by subscriptionMail.ts.
 */
import { formatDay, todayInVienna } from "../platform/inputs";
import { formatCents } from "../platform/money";
import { type BillingInterval, priceText } from "./plans";
import type { NoticeKind } from "./subscriptionRules";
import {
  buildDashboardMail,
  type DashboardMail,
  typed,
} from "../helper/api/email/mailLayout";
import type { MailContent } from "../helper/api/email/invitationMail";

export type BillingMailKind =
  | NoticeKind
  | "activeAgain"
  | "cancelled"
  | "newPrice";

export interface BillingMailFacts {
  companyName: string;
  planName: string;
  /** Page „Abo“. */
  url: string;
  /** Last day of the trial, day it becomes read-only, end after cancelling… */
  day: Date | null;
  /** Of the new price. */
  price?: { netCents: number; interval: BillingInterval } | null;
}

const dayText = (date: Date | null): string =>
  date ? formatDay(todayInVienna(date)) : "";

const PAY = "Zahlungsart prüfen";
const OPEN = "Zum Abo";
/** Said wherever somebody could fear for their data. */
const NOTHING_LOST =
  "Ihre Daten bleiben erhalten, und Sie können sie jederzeit ansehen und herunterladen.";
/** Working for others costs nothing, with or without a plan. */
const JOBS_GO_ON =
  "Aufträge, die Ihnen andere Firmen geben, können Sie weiterhin kostenlos annehmen und erledigen.";

export function buildBillingMail(
  kind: BillingMailKind,
  { companyName, planName, url, day, price }: BillingMailFacts
): MailContent {
  const plan = planName ? `„${planName}“` : "Ihr Paket";
  const date = dayText(day);
  const mails: Record<
    BillingMailKind,
    Pick<DashboardMail, "paragraphs"> & { subject: string; button: string }
  > = {
    choosePlan: {
      subject: `Bitte ein Paket wählen bis ${date}`,
      paragraphs: [
        `${companyName} arbeitet noch ohne Paket. Ab ${date} kann im Dashboard nur noch gelesen werden, bis Sie eines wählen.`,
        JOBS_GO_ON,
        NOTHING_LOST,
      ],
      button: "Paket wählen",
    },
    noPlan: {
      subject: "Jetzt fehlt ein Paket",
      paragraphs: [
        `${companyName} hat noch kein Paket. Darum kann im Dashboard jetzt nur noch gelesen werden. Sobald Sie eines wählen, geht alles sofort weiter.`,
        JOBS_GO_ON,
        NOTHING_LOST,
      ],
      button: "Paket wählen",
    },
    trialEnds: {
      subject: `Ihre Probezeit endet am ${date}`,
      paragraphs: [
        `Die Probezeit von ${plan} für ${companyName} endet am ${date}. Danach läuft das Paket weiter und wird bezahlt.`,
        "Wenn Sie nicht weitermachen möchten, können Sie bis dahin mit einem Klick kündigen.",
      ],
      button: OPEN,
    },
    paymentFailed: {
      subject: "Ihre Zahlung ist nicht angekommen",
      paragraphs: [
        `Die Zahlung für ${plan} von ${companyName} ist noch offen. Bitte prüfen Sie Ihre Zahlungsart.`,
        `Bis ${date} ändert sich nichts. Danach kann im Dashboard nur noch gelesen werden, bis bezahlt ist.`,
      ],
      button: PAY,
    },
    paymentReminder: {
      subject: "Erinnerung: Zahlung noch offen",
      paragraphs: [
        `Die Zahlung für ${plan} von ${companyName} ist weiterhin offen.`,
        `Ab ${date} kann im Dashboard nur noch gelesen werden, bis bezahlt ist.`,
      ],
      button: PAY,
    },
    soonReadOnly: {
      subject: `Ab ${date} nur noch lesen`,
      paragraphs: [
        `Die Zahlung für ${plan} ist noch offen. Ab ${date} kann ${companyName} im Dashboard nur noch lesen.`,
        `Sobald bezahlt ist, geht alles sofort wieder. ${NOTHING_LOST}`,
      ],
      button: PAY,
    },
    readOnly: {
      subject: "Im Dashboard kann jetzt nur gelesen werden",
      paragraphs: [
        `${companyName} kann im Dashboard im Moment nur lesen, weil kein bezahltes Paket läuft.`,
        `Sobald das geklärt ist, geht alles sofort wieder. ${NOTHING_LOST}`,
      ],
      button: OPEN,
    },
    activeAgain: {
      subject: "Alles geht wieder",
      paragraphs: [
        `Danke! ${companyName} kann im Dashboard wieder ganz normal arbeiten.`,
      ],
      button: OPEN,
    },
    cancelled: {
      subject: "Ihre Kündigung ist angekommen",
      paragraphs: [
        `${plan} für ${companyName} ist gekündigt und endet am ${date}. Bis dahin geht alles wie gewohnt.`,
        `Danach kann im Dashboard gelesen, aber nichts mehr geändert werden. ${NOTHING_LOST}`,
        "Bis zum letzten Tag können Sie die Kündigung mit einem Klick zurücknehmen.",
      ],
      button: OPEN,
    },
    ended: {
      subject: "Ihr Paket ist beendet",
      paragraphs: [
        `${plan} für ${companyName} ist beendet. Im Dashboard kann jetzt nur noch gelesen werden.`,
        `${NOTHING_LOST} Wenn Sie wieder loslegen möchten, wählen Sie einfach ein Paket.`,
      ],
      button: OPEN,
    },
    newPrice: {
      subject: `Neuer Preis ab ${date}`,
      paragraphs: [
        `Der Preis für ${plan} von ${companyName} ändert sich am ${date}${
          price
            ? ` auf ${priceText(price.netCents, price.interval)} ohne Umsatzsteuer`
            : ""
        }. Bis dahin bleibt er, wie er ist.`,
        "Sie müssen nichts tun. Wenn Ihnen das nicht passt, können Sie vorher das Paket wechseln oder kündigen.",
      ],
      button: OPEN,
    },
  };
  const { subject, paragraphs, button } = mails[kind];
  return buildDashboardMail(({ t }) => ({
    subject: typed(`${t(subject)} – ${companyName}`),
    paragraphs,
    button: { label: button, url },
    footer:
      "Diese E-Mail geht an die Administratoren der Firma und an die Adresse für Rechnungen.",
  }));
}

/** To the operator: an amount „auf Rechnung“ is due, somebody has to send it. */
export const buildInvoiceDueMail = ({
  companyName,
  text,
  netCents,
  taxCents,
  url,
}: {
  companyName: string;
  text: string;
  netCents: number;
  taxCents: number;
  /** Page „Abos“. */
  url: string;
}): MailContent =>
  buildDashboardMail({
    subject: `Bitte Rechnung schreiben – ${companyName}`,
    paragraphs: [
      `${companyName} bezahlt auf Rechnung. Bitte schreiben Sie die Rechnung und tragen Sie die Zahlung ein, sobald sie da ist.`,
    ],
    facts: [
      ["Wofür", text],
      ["Ohne Umsatzsteuer", formatCents(netCents)],
      ["Mit Umsatzsteuer", formatCents(netCents + taxCents)],
    ],
    button: { label: "Zu den Abos", url },
  });
