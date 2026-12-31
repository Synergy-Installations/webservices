/**
 * Mail to the customer when the Anfrage moves to the next step — pure. It
 * says the same as the page (templates/stepTexts.ts). No notes, no names of
 * Subfirmen, no other steps.
 */
import type { StepText } from "../../../templates/stepTexts";
import type { MailContent } from "./invitationMail";
import { buildDashboardMail, buildOwnMail, type OwnText } from "./mailLayout";

export function stepChangeMail(
  input: {
    /** Title of the step that is current now. */
    stepTitle: string;
    text: Pick<StepText, "meaning" | "customer">;
    /** Name of the customer; empty if unknown. */
    customerName: string;
    projectUrl: string;
  },
  own?: OwnText | null
): MailContent {
  const title = input.stepTitle.trim();
  const where = input.text.meaning
    ? `Ihr Projekt ist jetzt beim Schritt „${title}“: ${input.text.meaning}`
    : `Ihr Projekt ist jetzt beim Schritt „${title}“.`;
  const fixed = {
    button: { label: "Zur Anfrage", url: input.projectUrl },
    footer:
      "Melden Sie sich mit dieser E-Mail-Adresse an, dann sehen Sie Ihr Projekt. Fragen? Antworten Sie einfach auf diese E-Mail.",
  };
  if (own) {
    return buildOwnMail(
      own,
      {
        "kunde.name": input.customerName,
        "schritt.name": title,
        "schritt.satz": where,
        "schritt.aufgabe": input.text.customer,
      },
      fixed
    );
  }
  return buildDashboardMail({
    subject: `Ihr Projekt geht weiter: ${title}`,
    name: input.customerName,
    paragraphs: [where, `Müssen Sie etwas tun? ${input.text.customer}`],
    ...fixed,
  });
}

/** What became of the mail, for the page. */
export type CustomerMailResult = "sent" | "failed";

/**
 * May this save send the customer a mail? Only if it was asked for, the
 * function is on, the user may change the status, the step really changed
 * and there is an address. Taking the mark away sends nothing.
 */
export function wantsCustomerMail(input: {
  requested: unknown;
  featureOn: boolean;
  mayChangeStatus: boolean;
  before: string | null;
  after: string | null | undefined;
  emailAddress: string | null | undefined;
}): boolean {
  return (
    input.requested === true &&
    input.featureOn &&
    input.mayChangeStatus &&
    !!input.after &&
    input.after !== input.before &&
    !!input.emailAddress?.trim()
  );
}
