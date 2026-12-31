/** The mails after an Anfrage from an own questionnaire. Pure. */
import {
  buildDashboardMail,
  mailAsWritten,
  type DashboardMail,
} from "../helper/api/email/mailLayout";
import type { FormMail } from "./definition";
import type { FormLanguage } from "./texts";

const CUSTOMER = {
  de: {
    subject: "Ihre Anfrage bei {company}",
    text: "Vielen Dank für Ihre Anfrage. Wir haben sie bekommen und melden uns bei Ihnen.",
    hello: "Guten Tag,",
    booked: "Ihr Termin am {day} ist eingetragen.",
    invitation:
      "Mit dem Knopf legen Sie kostenlos ein Konto an. Danach sehen Sie, wie es mit Ihrer Anfrage weitergeht, und können uns schreiben.",
    button: "Anfrage verfolgen",
    account:
      "Sie haben schon ein Konto mit dieser E-Mail-Adresse? Dann melden Sie sich hier an:",
    footer:
      "Sie haben keine Anfrage geschickt? Dann hat jemand Ihre Adresse irrtümlich eingetragen und Sie können diese E-Mail löschen.",
  },
  en: {
    subject: "Your request to {company}",
    text: "Thank you for your request. We have received it and will get in touch with you.",
    hello: "Hello,",
    booked: "Your appointment on {day} is booked.",
    invitation:
      "The button lets you create a free account. There you can see how your request is going and write to us.",
    button: "Follow your request",
    account:
      "You already have an account with this email address? Sign in here:",
    footer:
      "You did not send a request? Then somebody entered your address by mistake and you can delete this email.",
  },
} as const satisfies Record<FormLanguage, Record<string, string>>;

/**
 * To the address somebody typed, which may be the one of another person. So
 * nothing that was typed goes in here: the words are those of the company.
 */
export function customerMail(input: {
  language: FormLanguage;
  mail: FormMail;
  company: string;
  bookedDay: string | null;
  signUpUrl: string;
  projectUrl: string;
}) {
  const { mail, company } = input;
  const words = CUSTOMER[input.language];
  const content: DashboardMail = {
    subject: (mail.subject.trim() || words.subject).replace(
      "{company}",
      company
    ),
    greets: false,
    paragraphs: [
      ...(mail.text.trim()
        ? mail.text.trim().split(/\n{2,}/)
        : [words.hello, words.text]),
      ...(input.bookedDay
        ? [words.booked.replace("{day}", input.bookedDay)]
        : []),
    ],
    ...(mail.withInvitation
      ? {
          button: { label: words.button, url: input.signUpUrl },
          afterButton: [
            words.invitation,
            `${words.account}\n${input.projectUrl}`,
          ],
        }
      : {}),
    footer: words.footer,
  };
  return mailAsWritten(content);
}

export function officeFormMail(input: {
  /** Name of the questionnaire. */
  form: string;
  answers: readonly (readonly [label: string, value: string])[];
  /** „12.01.2027“, or why there is none. */
  montage: string | null;
  projectUrl: string;
}) {
  return buildDashboardMail({
    subject: `Neue Anfrage: ${input.form}`,
    paragraphs: [
      `über den Fragebogen „${input.form}“ ist eine neue Anfrage gekommen.`,
    ],
    facts: [
      ...input.answers,
      ...(input.montage ? [["Termin", input.montage] as const] : []),
    ],
    button: { label: "Anfrage öffnen", url: input.projectUrl },
    footer: "Wenn Sie auf diese E-Mail antworten, schreiben Sie dem Kunden.",
  });
}

/** Once a day, when no more Anfragen are let in. */
export const fullFormMail = (input: {
  form: string;
  perDay: number;
  settingsUrl: string;
}) =>
  buildDashboardMail({
    subject: `Fragebogen „${input.form}“: Tagesgrenze erreicht`,
    paragraphs: [
      `heute sind über den Fragebogen „${input.form}“ schon ${input.perDay} Anfragen gekommen. Weitere werden bis Mitternacht nicht angenommen.`,
      "Sind das echte Anfragen, können Sie die Grenze bei den Einstellungen unter „Funktionen“ erhöhen. Sieht es nach Missbrauch aus, legen Sie den Fragebogen still.",
    ],
    button: { label: "Einstellungen öffnen", url: input.settingsUrl },
  });
